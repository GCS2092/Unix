<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Enrollment;
use App\Models\EnrollmentPayment;
use App\Models\Invoice;
use App\Models\User;
use App\Services\ActivityLogger;
use App\Services\EnrollmentBalance;
use App\Services\InvoiceIssuer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class EnrollmentPaymentController extends Controller
{
    private const PURPOSES = 'deposit,balance,full,registration,previous,other';

    private const METHODS = 'cash,transfer,mobile_money,card,other';

    public function index(Request $request, Enrollment $enrollment): JsonResponse
    {
        abort_if($request->user()->isInstructorOnly(), 403);

        return response()->json(['data' => $this->payload($enrollment)]);
    }

    public function store(Request $request, Enrollment $enrollment, ActivityLogger $activity): JsonResponse
    {
        abort_if($request->user()->isInstructorOnly(), 403);

        $data = $request->validate([
            'amount' => ['required', 'integer', 'min:1', 'max:100000000'],
            'method' => ['required', 'in:'.self::METHODS],
            'purpose' => ['nullable', 'in:'.self::PURPOSES],
            'reference' => ['nullable', 'string', 'max:120'],
            'paid_at' => ['nullable', 'date', 'before_or_equal:now'],
            'notify' => ['sometimes', 'boolean'],
            'note' => ['nullable', 'string', 'max:255'],
        ]);

        $result = DB::transaction(function () use ($enrollment, $data, $request) {
            $locked = Enrollment::query()->whereKey($enrollment->id)->lockForUpdate()->firstOrFail();
            $s = EnrollmentBalance::summary($locked);

            if (! $s['tracked']) {
                return ['error' => 'Cette inscription est antérieure au suivi des paiements : activez d\'abord le suivi.'];
            }
            $amount = (int) $data['amount'];
            if ($amount > $s['balance']) {
                return ['error' => 'Le montant dépasse le solde restant ('.$s['balance'].').'];
            }

            $dup = EnrollmentPayment::query()
                ->where('enrollment_id', $locked->id)
                ->where('amount', $amount)
                ->where('method', $data['method'])
                ->where('created_at', '>=', now()->subSeconds(60))
                ->exists();
            if ($dup) {
                return ['error' => 'Un versement identique vient d\'être enregistré il y a moins d\'une minute. Patientez 60 secondes si c\'est voulu.'];
            }

            $first = $s['paid'] === 0;
            $full = $amount >= $s['balance'];
            $purpose = $data['purpose'] ?? ($full ? ($first ? 'full' : 'balance') : ($first ? 'deposit' : 'other'));

            $payment = EnrollmentPayment::query()->create([
                'enrollment_id' => $locked->id,
                'amount' => $amount,
                'method' => $data['method'],
                'purpose' => $purpose,
                'reference' => $data['reference'] ?? null,
                'paid_at' => $data['paid_at'] ?? now(),
                'recorded_by' => $request->user()->id,
                'note' => $data['note'] ?? null,
            ]);

            return ['payment' => $payment];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], 422);
        }

        $fresh = $enrollment->refresh();
        if (EnrollmentBalance::summary($fresh)['status'] === 'settled') {
            try {
                app(InvoiceIssuer::class)->issueForEnrollment($fresh);
            } catch (\Throwable $e) {
                report($e);
            }
        }

        $this->confirmByEmail($fresh, $result['payment'], (bool) ($data['notify'] ?? true));
        $this->log($activity, $request, 'enrollment.payment_recorded', $fresh, [
            'enrollment_id' => $fresh->id,
            'amount' => (int) $data['amount'],
            'method' => $data['method'],
            'purpose' => $result['payment']->purpose,
        ]);

        return response()->json(['data' => $this->payload($fresh)], 201);
    }

    public function update(Request $request, Enrollment $enrollment, int $payment, ActivityLogger $activity): JsonResponse
    {
        abort_if($request->user()->isInstructorOnly(), 403);

        $data = $request->validate([
            'amount' => ['sometimes', 'integer', 'min:1', 'max:100000000'],
            'method' => ['sometimes', 'in:'.self::METHODS],
            'purpose' => ['sometimes', 'in:'.self::PURPOSES],
            'reference' => ['sometimes', 'nullable', 'string', 'max:120'],
            'paid_at' => ['sometimes', 'date', 'before_or_equal:now'],
            'note' => ['sometimes', 'nullable', 'string', 'max:255'],
        ]);

        $result = DB::transaction(function () use ($enrollment, $payment, $data) {
            $locked = Enrollment::query()->whereKey($enrollment->id)->lockForUpdate()->firstOrFail();
            $row = EnrollmentPayment::query()->where('enrollment_id', $locked->id)->whereKey($payment)->lockForUpdate()->first();

            if ($row === null) {
                return ['error' => 'Versement introuvable.', 'status' => 404];
            }
            if ($row->order_id !== null) {
                return ['error' => 'Un versement issu d\'une commande ne peut pas être modifié ici.', 'status' => 422];
            }
            if (Invoice::query()->where('enrollment_id', $locked->id)->where('status', 'issued')->exists()) {
                return ['error' => 'Une facture a déjà été émise pour cette inscription : les versements sont verrouillés.', 'status' => 422];
            }
            if (isset($data['amount'])) {
                $max = EnrollmentBalance::summary($locked)['balance'] + (int) $row->amount;
                if ((int) $data['amount'] > $max) {
                    return ['error' => 'Le montant dépasse le solde restant ('.$max.').', 'status' => 422];
                }
            }

            $before = ['amount' => (int) $row->amount, 'method' => $row->method, 'purpose' => $row->purpose];
            $row->fill($data)->save();

            return ['before' => $before, 'row' => $row];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], $result['status']);
        }

        $fresh = $enrollment->refresh();
        if (EnrollmentBalance::summary($fresh)['status'] === 'settled') {
            try {
                app(InvoiceIssuer::class)->issueForEnrollment($fresh);
            } catch (\Throwable $e) {
                report($e);
            }
        }

        $this->log($activity, $request, 'enrollment.payment_updated', $fresh, [
            'enrollment_id' => $fresh->id,
            'payment_id' => $payment,
            'before' => $result['before'],
            'after' => ['amount' => (int) $result['row']->amount, 'method' => $result['row']->method, 'purpose' => $result['row']->purpose],
        ]);

        return response()->json(['data' => $this->payload($fresh)]);
    }

    public function destroy(Request $request, Enrollment $enrollment, int $payment, ActivityLogger $activity): JsonResponse
    {
        abort_if($request->user()->isInstructorOnly(), 403);

        $row = EnrollmentPayment::query()->where('enrollment_id', $enrollment->id)->whereKey($payment)->first();
        if ($row === null) {
            return response()->json(['message' => 'Versement introuvable.'], 404);
        }
        if ($row->order_id !== null) {
            return response()->json(['message' => 'Un versement issu d\'une commande ne peut pas être supprimé ici.'], 422);
        }
        if (Invoice::query()->where('enrollment_id', $enrollment->id)->where('status', 'issued')->exists()) {
            return response()->json(['message' => 'Une facture a déjà été émise pour cette inscription : les versements sont verrouillés.'], 422);
        }

        $amount = (int) $row->amount;
        $snap = [
            'method' => $row->method,
            'purpose' => $row->purpose,
            'reference' => $row->reference,
            'paid_at' => $row->paid_at?->toIso8601String(),
            'note' => $row->note,
        ];
        $row->delete();

        $this->log($activity, $request, 'enrollment.payment_deleted', $enrollment, [
            'enrollment_id' => $enrollment->id,
            'amount' => $amount,
            'deleted' => $snap,
        ]);

        return response()->json(['data' => $this->payload($enrollment->refresh())]);
    }

    /** Active le suivi sur une inscription anterieure : prix convenu et montant deja paye. */
    public function startTracking(Request $request, Enrollment $enrollment, ActivityLogger $activity): JsonResponse
    {
        abort_if($request->user()->isInstructorOnly(), 403);

        $data = $request->validate([
            'agreed_price' => ['required', 'integer', 'min:0', 'max:100000000'],
            'already_paid' => ['nullable', 'integer', 'min:0', 'max:100000000'],
            'paid_at' => ['nullable', 'date', 'before_or_equal:now'],
            'method' => ['nullable', 'in:'.self::METHODS],
            'note' => ['nullable', 'string', 'max:255'],
        ]);
        $paid = (int) ($data['already_paid'] ?? 0);
        if ($paid > (int) $data['agreed_price']) {
            return response()->json(['message' => 'Le montant déjà payé dépasse le prix convenu.'], 422);
        }

        $result = DB::transaction(function () use ($enrollment, $data, $paid, $request) {
            $locked = Enrollment::query()->whereKey($enrollment->id)->lockForUpdate()->firstOrFail();
            if ($locked->payment_tracked) {
                return ['error' => 'Le suivi des paiements est déjà actif pour cette inscription.'];
            }

            $locked->forceFill(['payment_tracked' => true, 'agreed_price' => (int) $data['agreed_price']])->save();

            if ($paid > 0) {
                EnrollmentPayment::query()->create([
                    'enrollment_id' => $locked->id,
                    'amount' => $paid,
                    'method' => $data['method'] ?? 'other',
                    'purpose' => 'previous',
                    'paid_at' => $data['paid_at'] ?? now(),
                    'recorded_by' => $request->user()->id,
                    'note' => $data['note'] ?? 'Reprise des paiements antérieurs',
                ]);
            }

            return ['ok' => true];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], 422);
        }

        $this->log($activity, $request, 'enrollment.payment_tracking_started', $enrollment, [
            'enrollment_id' => $enrollment->id,
            'agreed_price' => (int) $data['agreed_price'],
            'already_paid' => $paid,
        ]);

        return response()->json(['data' => $this->payload($enrollment->refresh())], 201);
    }

    public function access(Request $request, Enrollment $enrollment, ActivityLogger $activity): JsonResponse
    {
        abort_if($request->user()->isInstructorOnly(), 403);

        $data = $request->validate(['override' => ['nullable', 'in:granted,blocked']]);
        $enrollment->forceFill(['access_override' => $data['override'] ?? null])->save();

        $this->log($activity, $request, 'enrollment.access_changed', $enrollment, [
            'enrollment_id' => $enrollment->id,
            'override' => $data['override'] ?? null,
        ]);

        return response()->json(['data' => $this->payload($enrollment->refresh())]);
    }

    /** Génère (ou renvoie) la facture formation une fois le paiement complet. */
    public function invoice(Request $request, Enrollment $enrollment, InvoiceIssuer $invoices): JsonResponse
    {
        abort_if($request->user()->isInstructorOnly(), 403);

        $fresh = $enrollment->refresh();
        $s = EnrollmentBalance::summary($fresh);
        if (! $s['tracked'] || $s['status'] !== 'settled' || $s['total'] <= 0) {
            return response()->json(['message' => 'La facture ne peut être générée qu\'une fois le paiement complet.'], 422);
        }

        try {
            $invoice = $invoices->issueForEnrollment($fresh);
        } catch (\Throwable $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json(['data' => ['invoice' => [
            'id' => $invoice->id,
            'number' => $invoice->number,
            'status' => $invoice->status,
            'issued_at' => $invoice->issued_at?->toIso8601String(),
        ]]]);
    }

    /** PDF de la facture formation (meme rendu que les factures, branding IGA). */
    public function invoicePdf(Request $request, Enrollment $enrollment): \Symfony\Component\HttpFoundation\Response
    {
        abort_if($request->user()->isInstructorOnly(), 403);

        $invoice = Invoice::query()->where('enrollment_id', $enrollment->id)->where('status', 'issued')->orderByDesc('id')->first();
        if ($invoice === null) {
            return response()->json(['message' => 'Aucune facture pour cette inscription.'], 404);
        }

        return response(app(\App\Services\InvoiceService::class)->outputInvoice($invoice), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="'.$invoice->number.'.pdf"',
        ]);
    }

    private function confirmByEmail(Enrollment $enrollment, EnrollmentPayment $payment, bool $notify): void
    {
        if (! $notify || ! \App\Notifications\LiveInvitationNotification::mailReady()) {
            return;
        }

        try {
            $e = Enrollment::query()->with(['user', 'course'])->find($enrollment->id);
            if ($e === null || $e->user === null || $e->user->is_blocked) {
                return;
            }
            $s = EnrollmentBalance::summary($e);
            $base = rtrim((string) config('app.frontend_url', config('app.url')), '/');
            $e->user->notify(new \App\Notifications\PaymentReceivedNotification(
                (string) ($e->course?->title ?? ''),
                (int) $payment->amount,
                (string) $payment->purpose,
                (string) $payment->method,
                ($payment->paid_at ?? now())->format('d/m/Y'),
                $s['total'],
                $s['paid'],
                $s['balance'],
                $payment->reference,
                $base.'/etudiant',
            ));
        } catch (\Throwable $ex) {
            report($ex);
        }
    }
    /** @param array<string, mixed> $meta */
    private function log(ActivityLogger $activity, Request $request, string $action, Enrollment $enrollment, array $meta): void
    {
        try {
            $activity->log($request->user(), $action, $enrollment, $meta);
        } catch (\Throwable $e) {
            report($e);
        }
    }

    /** @return array<string, mixed> */
    private function payload(Enrollment $enrollment): array
    {
        $enrollment->loadMissing(['course:id,title,price,deposit_type,deposit_value,access_policy,balance_due_days', 'user:id,name,email']);
        $rows = EnrollmentPayment::query()->where('enrollment_id', $enrollment->id)->orderByDesc('paid_at')->orderByDesc('id')->get();
        $names = User::query()->whereIn('id', $rows->pluck('recorded_by')->filter()->unique())->pluck('name', 'id');

        return [
            'enrollment_id' => $enrollment->id,
            'user_name' => $enrollment->user?->name,
            'course_title' => $enrollment->course?->title,
            'summary' => EnrollmentBalance::summary($enrollment),
            'deposit' => $enrollment->course ? EnrollmentBalance::depositFor($enrollment->course) : 0,
            'due_at' => EnrollmentBalance::dueAt($enrollment)?->toIso8601String(),
            'overdue' => EnrollmentBalance::isOverdue($enrollment),
            'access' => [
                'policy' => (string) ($enrollment->course?->access_policy ?? 'always'),
                'override' => $enrollment->access_override,
                'granted' => EnrollmentBalance::hasAccess($enrollment),
            ],
            'invoice' => ($inv = Invoice::query()->where('enrollment_id', $enrollment->id)->orderByDesc('id')->first(['id', 'number', 'status', 'issued_at'])) ? [
                'id' => $inv->id,
                'number' => $inv->number,
                'status' => $inv->status,
                'issued_at' => $inv->issued_at?->toIso8601String(),
            ] : null,
            'payments' => $rows->map(fn (EnrollmentPayment $p) => [
                'id' => $p->id,
                'amount' => (int) $p->amount,
                'method' => $p->method,
                'purpose' => $p->purpose,
                'reference' => $p->reference,
                'paid_at' => $p->paid_at?->toIso8601String(),
                'note' => $p->note,
                'from_order' => $p->order_id !== null,
                'recorded_by' => $names[$p->recorded_by] ?? null,
            ])->values(),
        ];
    }
}