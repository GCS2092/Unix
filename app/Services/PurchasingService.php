<?php

namespace App\Services;

use App\Enums\PurchaseOrderStatus;
use App\Enums\StockMovementReason;
use App\Models\Product;
use App\Models\PurchaseOrder;
use App\Models\PurchaseOrderItem;
use App\Models\PurchaseReceipt;
use App\Models\PurchaseReceiptItem;
use App\Models\StockMovement;
use App\Models\Supplier;
use App\Models\SupplierPayment;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class PurchasingService
{
    /**
     * Remplace les lignes d'un brouillon et recalcule le total.
     * Le cout unitaire est pre-rempli depuis le pivot produit_fournisseur s'il n'est pas fourni.
     *
     * @param  array<int, array{product_id:int, quantity_ordered:int, unit_cost?:?int, supplier_sku?:?string}>  $items
     */
    public function syncItems(PurchaseOrder $po, array $items): void
    {
        $productIds = collect($items)->pluck('product_id')->map(fn ($id) => (int) $id)->unique()->values();
        $products = Product::query()->whereIn('id', $productIds)->get()->keyBy('id');

        // Cout d'achat connu via la liaison produit <-> fournisseur.
        $pivotCosts = DB::table('product_supplier')
            ->where('supplier_id', $po->supplier_id)
            ->whereIn('product_id', $productIds->all())
            ->get()
            ->keyBy('product_id');

        $total = 0;
        $rows = [];
        foreach ($items as $i => $item) {
            $productId = (int) $item['product_id'];
            $product = $products->get($productId);
            if ($product === null) {
                throw ValidationException::withMessages([
                    "items.{$i}.product_id" => 'Produit introuvable.',
                ]);
            }
            if ($product->kind === 'bundle') {
                throw ValidationException::withMessages([
                    "items.{$i}.product_id" => 'Un pack n\'a pas de stock propre : commandez ses composants.',
                ]);
            }

            $cost = array_key_exists('unit_cost', $item) && $item['unit_cost'] !== null
                ? (int) $item['unit_cost']
                : ($pivotCosts->get($productId)?->cost_price !== null ? (int) $pivotCosts->get($productId)->cost_price : null);

            $qty = (int) $item['quantity_ordered'];
            $total += $qty * (int) ($cost ?? 0);

            $rows[] = [
                'purchase_order_id' => $po->id,
                'product_id' => $productId,
                'product_name' => $product->name,
                'supplier_sku' => $item['supplier_sku'] ?? $pivotCosts->get($productId)?->supplier_sku,
                'quantity_ordered' => $qty,
                'quantity_received' => 0,
                'unit_cost' => $cost,
                'created_at' => now(),
                'updated_at' => now(),
            ];
        }

        DB::transaction(function () use ($po, $rows, $total): void {
            $po->items()->delete();
            if ($rows !== []) {
                PurchaseOrderItem::query()->insert($rows);
            }
            $po->forceFill(['total_amount' => $total])->save();
        });
    }

    /** Brouillon -> envoye : le bon engage desormais la dette fournisseur. */
    public function send(PurchaseOrder $po): PurchaseOrder
    {
        return DB::transaction(function () use ($po): PurchaseOrder {
            $locked = PurchaseOrder::query()->lockForUpdate()->findOrFail($po->id);
            if ($locked->status !== PurchaseOrderStatus::Draft) {
                throw ValidationException::withMessages(['status' => 'Seul un brouillon peut etre envoye.']);
            }
            if (! $locked->items()->exists()) {
                throw ValidationException::withMessages(['items' => 'Ajoutez au moins une ligne avant d\'envoyer le bon.']);
            }

            $locked->forceFill(['status' => PurchaseOrderStatus::Sent])->save();

            return $locked->fresh();
        });
    }

    /** Annule un brouillon ou un bon envoye (les receptions deja faites restent valides). */
    public function cancel(PurchaseOrder $po): PurchaseOrder
    {
        return DB::transaction(function () use ($po): PurchaseOrder {
            $locked = PurchaseOrder::query()->lockForUpdate()->findOrFail($po->id);
            if (! in_array($locked->status, [PurchaseOrderStatus::Draft, PurchaseOrderStatus::Sent], true)) {
                throw ValidationException::withMessages(['status' => 'Seul un brouillon ou un bon envoye peut etre annule.']);
            }

            $locked->forceFill(['status' => PurchaseOrderStatus::Cancelled])->save();

            return $locked->fresh();
        });
    }

    /**
     * Receptionne des quantites sur un bon envoye (partielle ou complete).
     * Met a jour le stock via des mouvements 'restock' lies au fournisseur et au recu.
     *
     * @param  array<int, array{item_id:int, quantity:int}>  $lines
     */
    public function receive(PurchaseOrder $po, array $lines, User $admin, ?string $note = null): PurchaseReceipt
    {
        return DB::transaction(function () use ($po, $lines, $admin, $note): PurchaseReceipt {
            $locked = PurchaseOrder::query()->with('items')->lockForUpdate()->findOrFail($po->id);

            if (! in_array($locked->status, [PurchaseOrderStatus::Sent, PurchaseOrderStatus::PartiallyReceived], true)) {
                throw ValidationException::withMessages(['status' => 'Ce bon ne peut plus etre receptionne.']);
            }

            $byId = $locked->items->keyBy('id');
            $receipt = PurchaseReceipt::query()->create([
                'purchase_order_id' => $locked->id,
                'user_id' => $admin->id,
                'note' => $note,
            ]);

            $stock = app(StockService::class);
            $movementNote = 'Réception '.$locked->reference.($note ? ' — '.$note : '');

            // Tri par produit pour un ordre de verrouillage stable.
            $sorted = collect($lines)
                ->map(fn ($l) => ['item' => $byId->get((int) ($l['item_id'] ?? 0)), 'qty' => (int) ($l['quantity'] ?? 0)])
                ->filter(fn ($l) => $l['item'] !== null && $l['qty'] > 0)
                ->sortBy(fn ($l) => (int) $l['item']->product_id)
                ->values();

            if ($sorted->isEmpty()) {
                throw ValidationException::withMessages(['items' => 'Aucune quantite a receptionner.']);
            }

            foreach ($sorted as $line) {
                /** @var PurchaseOrderItem $item */
                $item = $line['item'];
                $qty = $line['qty'];

                if ($qty > $item->remaining()) {
                    throw ValidationException::withMessages([
                        'items' => "Quantite superieure au reste a recevoir pour « {$item->product_name} » ({$item->remaining()} restante(s)).",
                    ]);
                }

                PurchaseReceiptItem::query()->create([
                    'purchase_receipt_id' => $receipt->id,
                    'purchase_order_item_id' => $item->id,
                    'product_id' => $item->product_id,
                    'product_name' => $item->product_name,
                    'quantity' => $qty,
                    'unit_cost' => $item->unit_cost,
                ]);

                $item->increment('quantity_received', $qty);

                // Produit supprime entre-temps : on receptionne quand meme, sans toucher au stock.
                $product = $item->product_id !== null
                    ? Product::query()->find($item->product_id)
                    : null;
                if ($product !== null) {
                    $stock->adjust(
                        $product,
                        $qty,
                        StockMovementReason::Restock,
                        $admin,
                        $movementNote,
                        $locked->supplier,
                        $receipt->id,
                    );
                }
            }

            $locked->load('items');
            $fullyReceived = $locked->items->every(fn (PurchaseOrderItem $i) => $i->quantity_received >= $i->quantity_ordered);
            $locked->forceFill([
                'status' => $fullyReceived ? PurchaseOrderStatus::Received : PurchaseOrderStatus::PartiallyReceived,
            ])->save();

            return $receipt->fresh('items');
        });
    }

    /**
     * Paiement a un fournisseur. Peut etre rattache a un bon precis ou general (avance).
     */
    public function recordPayment(
        Supplier $supplier,
        int $amount,
        ?PurchaseOrder $purchaseOrder,
        ?Carbon $paidAt,
        ?string $method,
        ?string $note,
        User $admin,
    ): SupplierPayment {
        if ($amount <= 0) {
            throw ValidationException::withMessages(['amount' => 'Le montant doit etre superieur a zero.']);
        }

        if ($purchaseOrder !== null && $purchaseOrder->supplier_id !== $supplier->id) {
            throw ValidationException::withMessages(['purchase_order_id' => 'Ce bon appartient a un autre fournisseur.']);
        }

        return SupplierPayment::query()->create([
            'supplier_id' => $supplier->id,
            'purchase_order_id' => $purchaseOrder?->id,
            'amount' => $amount,
            'method' => $method,
            'paid_at' => $paidAt ?? now()->toDateString(),
            'note' => $note,
            'created_by' => $admin->id,
        ]);
    }

    /**
     * Dettes par fournisseur : total des bons engages - total des paiements.
     * Un solde negatif = avance / credit chez le fournisseur.
     *
     * @return array<int, array{supplier_id:int, supplier:string, ordered:int, paid:int, balance:int, orders_count:int}>
     */
    public function balances(): array
    {
        $debtStatuses = [
            PurchaseOrderStatus::Sent->value,
            PurchaseOrderStatus::PartiallyReceived->value,
            PurchaseOrderStatus::Received->value,
        ];

        $orderedRows = DB::table('purchase_orders')
            ->join('suppliers', 'suppliers.id', '=', 'purchase_orders.supplier_id')
            ->whereIn('purchase_orders.status', $debtStatuses)
            ->groupBy('purchase_orders.supplier_id', 'suppliers.name')
            ->selectRaw('purchase_orders.supplier_id, suppliers.name as supplier_name, SUM(purchase_orders.total_amount) as ordered, COUNT(*) as orders_count')
            ->get();

        $paidRows = DB::table('supplier_payments')
            ->groupBy('supplier_id')
            ->selectRaw('supplier_id, SUM(amount) as paid')
            ->pluck('paid', 'supplier_id');

        $rows = [];
        foreach ($orderedRows as $row) {
            $paid = (int) ($paidRows[$row->supplier_id] ?? 0);
            $rows[] = [
                'supplier_id' => (int) $row->supplier_id,
                'supplier' => $row->supplier_name,
                'ordered' => (int) $row->ordered,
                'paid' => $paid,
                'balance' => (int) $row->ordered - $paid,
                'orders_count' => (int) $row->orders_count,
            ];
        }

        // Fournisseurs avec paiements mais aucun bon engage (avances).
        $knownIds = array_column($rows, 'supplier_id');
        $extraPaid = DB::table('supplier_payments')
            ->join('suppliers', 'suppliers.id', '=', 'supplier_payments.supplier_id')
            ->whereNotIn('supplier_payments.supplier_id', $knownIds === [] ? [0] : $knownIds)
            ->groupBy('supplier_payments.supplier_id', 'suppliers.name')
            ->selectRaw('supplier_payments.supplier_id, suppliers.name as supplier_name, SUM(amount) as paid')
            ->get();
        foreach ($extraPaid as $row) {
            $rows[] = [
                'supplier_id' => (int) $row->supplier_id,
                'supplier' => $row->supplier_name,
                'ordered' => 0,
                'paid' => (int) $row->paid,
                'balance' => -(int) $row->paid,
                'orders_count' => 0,
            ];
        }

        usort($rows, fn ($a, $b) => $b['balance'] <=> $a['balance']);

        return $rows;
    }

    /**
     * Reference lisible et stable par fournisseur : BC-<PREFIX>-0007.
     * La numerotation est propre a chaque fournisseur (son prefixe est unique),
     * ce qui permet de suivre ses bons d'un coup d'oeil.
     */
    public function nextReference(Supplier $supplier): string
    {
        $prefix = strtoupper($supplier->reference_prefix ?: 'FRN');
        $seq = PurchaseOrder::query()->where('supplier_id', $supplier->id)->count() + 1;

        return sprintf('BC-%s-%04d', $prefix, $seq);
    }
}
