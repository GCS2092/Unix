<?php

namespace App\Services;

use App\Models\Enrollment;
use App\Models\EnrollmentPayment;
use App\Models\Invoice;
use App\Models\Order;
use App\Models\Product;
use Illuminate\Support\Facades\DB;

class InvoiceIssuer
{
    /** Émet la facture de la commande (une seule fois). À appeler DANS la transaction de paiement. */
    public function issueFor(Order $order): Invoice
    {
        $existing = Invoice::query()->where('order_id', $order->id)->first();
        if ($existing !== null) {
            return $existing;
        }

        $order->loadMissing('items.itemable', 'user');

        $issuedAt = $order->paid_at ?? now();
        $delivery = (int) ($order->delivery_fee ?? 0);

        return Invoice::query()->create([
            'order_id' => $order->id,
            'number' => $this->nextNumber((int) $issuedAt->format('Y')),
            'status' => 'issued',
            'issued_at' => $issuedAt,
            'customer_name' => $order->user?->name ?? $order->guest_name,
            'customer_email' => $order->recipientEmail(),
            'customer_phone' => $order->phone,
            'customer_address' => implode(', ', array_filter([$order->address, $order->district, $order->city, $order->landmark])),
            'currency' => $order->currency ?: 'XOF',
            'subtotal' => (int) ($order->subtotal ?? ((int) $order->total - $delivery)),
            'delivery_fee' => $delivery,
            'total' => (int) $order->total,
            'locale' => $order->locale ?? null,
            'items' => $order->items->map(function ($i): array {
                $m = $i->itemable;

                return [
                    'name' => $m instanceof Product ? $m->name : ($m->title ?? $m->name ?? 'Article'),
                    'quantity' => (int) $i->quantity,
                    'unit_price' => (int) $i->unit_price,
                    'line_total' => (int) $i->line_total,
                ];
            })->values()->all(),
            'seller' => config('invoice'),
        ]);
    }

    /** Émet la facture de vente d'une formation une fois le paiement complet. */
    public function issueForEnrollment(Enrollment $enrollment): Invoice
    {
        $existing = Invoice::query()->where('enrollment_id', $enrollment->id)->first();
        if ($existing !== null) {
            return $existing;
        }

        $enrollment->loadMissing(['user', 'course']);
        $summary = EnrollmentBalance::summary($enrollment);
        $total = (int) $summary['total'];
        if (! ($summary['tracked'] ?? false) || ($summary['status'] ?? '') !== 'settled' || $total <= 0) {
            throw new \RuntimeException('La facture formation ne peut être émise qu\'une fois le paiement complet.');
        }

        $issuedAt = EnrollmentPayment::query()
            ->where('enrollment_id', $enrollment->id)
            ->orderByDesc('paid_at')
            ->orderByDesc('id')
            ->first()?->paid_at ?? now();
        $brand = trim((string) (\App\Models\CertificateSetting::values()['brand'] ?? '')) ?: 'International Geospatial Academy';
        $seller = array_merge((array) config('invoice'), [
            'name' => $brand,
            'space' => 'formation',
            'brand' => $brand,
            'color' => \App\Support\Brand::color('formation'),
            'accent' => \App\Support\Brand::accent('formation'),
        ]);

        return Invoice::query()->create([
            'order_id' => null,
            'enrollment_id' => $enrollment->id,
            'space' => 'formation',
            'number' => $this->nextNumber((int) $issuedAt->format('Y')),
            'status' => 'issued',
            'issued_at' => $issuedAt,
            'customer_name' => $enrollment->user?->name,
            'customer_email' => $enrollment->user?->email,
            'customer_phone' => $enrollment->user?->phone,
            'customer_address' => null,
            'currency' => 'XOF',
            'subtotal' => $total,
            'delivery_fee' => 0,
            'total' => $total,
            'locale' => 'fr',
            'items' => [[
                'name' => $enrollment->course?->title ?? 'Formation',
                'quantity' => 1,
                'unit_price' => $total,
                'line_total' => $total,
            ]],
            'seller' => $seller,
        ]);
    }

    public function cancelFor(Order $order, ?string $reason = null): void
    {
        $invoice = Invoice::query()->where('order_id', $order->id)->where('status', 'issued')->lockForUpdate()->first();
        if ($invoice === null) {
            return;
        }

        Invoice::query()->whereKey($invoice->id)->update(['status' => 'cancelled', 'cancelled_at' => now()]);

        $remaining = $this->remainingToCredit($invoice);
        if ($remaining > 0) {
            $this->issueCreditNote($invoice, $reason, $remaining, 'cancellation');
        }
    }

    /** Montant de la facture pas encore credite par un avoir. */
    public function remainingToCredit(Invoice $invoice): int
    {
        $credited = (int) \App\Models\CreditNote::query()->where('invoice_id', $invoice->id)->sum('total');

        return max(0, (int) $invoice->total - $credited);
    }

    public function issueRefundNote(Invoice $invoice, int $amount, ?string $reason = null): \App\Models\CreditNote
    {
        return $this->issueCreditNote($invoice, $reason, $amount, 'refund');
    }

    /** Avoir du montant donne (tout le solde par defaut). Reprend les lignes de la facture s'il la couvre entierement. */
    public function issueCreditNote(Invoice $invoice, ?string $reason = null, ?int $amount = null, string $kind = 'cancellation'): \App\Models\CreditNote
    {
        $amount ??= $this->remainingToCredit($invoice);
        $first = ! \App\Models\CreditNote::query()->where('invoice_id', $invoice->id)->exists();
        $full = $first && $amount === (int) $invoice->total;
        $en = $invoice->locale === 'en';
        $now = now();

        if ($full) {
            $items = $invoice->items;
            $subtotal = (int) $invoice->subtotal;
            $delivery = (int) $invoice->delivery_fee;
        } else {
            $label = $kind === 'refund' ? ($en ? 'Refund' : 'Remboursement') : ($en ? 'Balance of cancelled order' : 'Solde de la commande annulée');
            $items = [[
                'name' => $label.' - '.($en ? 'invoice ' : 'facture ').$invoice->number,
                'quantity' => 1,
                'unit_price' => $amount,
                'line_total' => $amount,
            ]];
            $subtotal = $amount;
            $delivery = 0;
        }

        return \App\Models\CreditNote::query()->create([
            'invoice_id' => $invoice->id,
            'order_id' => $invoice->order_id,
            'number' => $this->nextCreditNumber((int) $now->format('Y')),
            'kind' => $kind,
            'issued_at' => $now,
            'reason' => $reason !== null && trim($reason) !== '' ? mb_substr(trim($reason), 0, 500) : null,
            'customer_name' => $invoice->customer_name,
            'customer_address' => $invoice->customer_address,
            'currency' => $invoice->currency,
            'subtotal' => $subtotal,
            'delivery_fee' => $delivery,
            'total' => $amount,
            'locale' => $invoice->locale,
            'items' => $items,
            'seller' => $invoice->seller,
        ]);
    }
    private function nextCreditNumber(int $year): string
    {
        DB::table('credit_note_sequences')->insertOrIgnore(['year' => $year, 'last_number' => 0]);

        $row = DB::table('credit_note_sequences')->where('year', $year)->lockForUpdate()->first();
        $next = (int) $row->last_number + 1;

        DB::table('credit_note_sequences')->where('year', $year)->update(['last_number' => $next]);

        return sprintf('AV-%d-%06d', $year, $next);
    }

    /** Numéro sans trou : le compteur est verrouillé et annulé avec la transaction si elle échoue. */
    private function nextNumber(int $year): string
    {
        DB::table('invoice_sequences')->insertOrIgnore(['year' => $year, 'last_number' => 0]);

        $row = DB::table('invoice_sequences')->where('year', $year)->lockForUpdate()->first();
        $next = (int) $row->last_number + 1;

        DB::table('invoice_sequences')->where('year', $year)->update(['last_number' => $next]);

        return sprintf('FAC-%d-%06d', $year, $next);
    }
}