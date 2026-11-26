<?php

namespace App\Services;

use App\Enums\StockMovementReason;
use App\Exceptions\InsufficientStockException;
use App\Models\Order;
use App\Models\Product;
use App\Models\StockMovement;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class StockService
{
    /**
     * Réserve (décrémente) le stock de toutes les lignes produit de la commande.
     * Les packs sont développés en composants. Tout ou rien. À appeler DANS une transaction.
     *
     * @throws InsufficientStockException
     */
    public function reserve(Order $order, ?Carbon $expiresAt = null): void
    {
        // Hors transaction, lockForUpdate ne protege rien : on s'enveloppe nous-memes.
        if (DB::transactionLevel() === 0) {
            DB::transaction(fn () => $this->reserve($order, $expiresAt));

            return;
        }

        // Garde anti double reservation : le drapeau est relu EN BASE, sous verrou.
        $alreadyHeld = (bool) Order::query()->whereKey($order->getKey())->lockForUpdate()->value('stock_reserved');
        if ($alreadyHeld) {
            return;
        }

        $quantities = $this->productQuantities($order, true);

        if ($quantities === []) {
            return; // commande sans produit physique
        }

        $products = $this->lockProducts(array_keys($quantities));

        foreach ($quantities as $productId => $qty) {
            $product = $products->get($productId);

            if ($product === null || $product->stock < $qty) {
                throw new InsufficientStockException(
                    $product?->localizedName() ?? "#{$productId}",
                    (int) $productId,
                    $product === null ? 0 : (int) $product->stock,
                    $qty,
                );
            }
        }

        foreach ($quantities as $productId => $qty) {
            $this->move($products->get($productId), -$qty, StockMovementReason::Reserve, $order);
        }

        $order->forceFill([
            'stock_reserved' => true,
            'reservation_expires_at' => $expiresAt,
        ])->save();
    }

    /**
     * Remet en vente le stock réservé par la commande. Idempotent :
     * ne fait rien si la commande ne détient pas de stock.
     *
     * Commande avec pack : on restitue exactement ce qui a été réservé (mouvements),
     * pas la composition actuelle du pack, qui a pu changer depuis.
     */
    public function release(Order $order, StockMovementReason $reason = StockMovementReason::Release): bool
    {
        if (DB::transactionLevel() === 0) {
            return DB::transaction(fn (): bool => $this->release($order, $reason));
        }

        // Garde anti double liberation (cron d'expiration + webhook en meme temps) :
        // le drapeau est relu EN BASE sous verrou, pas sur l'objet en memoire.
        $held = (bool) Order::query()->whereKey($order->getKey())->lockForUpdate()->value('stock_reserved');
        if (! $held) {
            return false;
        }

        $quantities = [];
        if ($this->orderHasBundle($order)) {
            $quantities = $this->heldQuantities($order);
        }
        if ($quantities === []) {
            $quantities = $this->productQuantities($order);
        }

        $products = $this->lockProducts(array_keys($quantities));

        foreach ($quantities as $productId => $qty) {
            $product = $products->get($productId);
            if ($product !== null) { // produit supprimé entre-temps : on ignore
                $this->move($product, $qty, $reason, $order);
            }
        }

        $order->forceFill([
            'stock_reserved' => false,
            'reservation_expires_at' => null,
        ])->save();

        return true;
    }

    /** Variation manuelle (+ ou -). Refuse de passer sous 0. */
    public function adjust(
        Product $product,
        int $delta,
        StockMovementReason $reason,
        ?User $admin = null,
        ?string $note = null,
        ?\App\Models\Supplier $supplier = null,
        ?int $purchaseReceiptId = null,
    ): StockMovement {
        return DB::transaction(function () use ($product, $delta, $reason, $admin, $note, $supplier, $purchaseReceiptId): StockMovement {
            $locked = Product::query()->without('images')->lockForUpdate()->findOrFail($product->id);

            $this->refuseBundle($locked);

            if ($locked->stock + $delta < 0) {
                throw ValidationException::withMessages([
                    'quantity' => "Stock insuffisant : il reste {$locked->stock} unité(s).",
                ]);
            }

            return $this->move($locked, $delta, $reason, null, $admin, $note, $supplier, $purchaseReceiptId);
        });
    }

    /** Fixe le stock à une valeur comptée (inventaire). */
    public function setTo(
        Product $product,
        int $newStock,
        StockMovementReason $reason,
        ?User $admin = null,
        ?string $note = null,
        ?\App\Models\Supplier $supplier = null,
        ?int $purchaseReceiptId = null,
    ): StockMovement {
        return DB::transaction(function () use ($product, $newStock, $reason, $admin, $note, $supplier, $purchaseReceiptId): StockMovement {
            $locked = Product::query()->without('images')->lockForUpdate()->findOrFail($product->id);

            $this->refuseBundle($locked);

            return $this->move($locked, $newStock - $locked->stock, $reason, null, $admin, $note, $supplier, $purchaseReceiptId);
        });
    }

    private function refuseBundle(Product $product): void
    {
        if ($product->kind === 'bundle') {
            throw ValidationException::withMessages([
                'quantity' => "Le stock d'un pack se calcule à partir de ses composants : ajustez le stock des composants.",
            ]);
        }
    }

    private function move(
        Product $product,
        int $delta,
        StockMovementReason $reason,
        ?Order $order = null,
        ?User $admin = null,
        ?string $note = null,
        ?\App\Models\Supplier $supplier = null,
        ?int $purchaseReceiptId = null,
    ): StockMovement {
        $movement = $this->moveRaw($product, $delta, $reason, $order, $admin, $note, $supplier, $purchaseReceiptId);

        // Action manuelle d'un admin : tracée aussi dans le journal d'activité.
        if ($order === null && $admin !== null) {
            app(ActivityLogger::class)->log($admin, 'stock.'.$reason->value, $product, [
                'product' => $product->name,
                'quantity_change' => $delta,
                'stock_after' => $movement->stock_after,
                'note' => $note,
                'supplier' => $supplier?->name,
            ]);
        }

        return $movement;
    }

    private function moveRaw(
        Product $product,
        int $delta,
        StockMovementReason $reason,
        ?Order $order = null,
        ?User $admin = null,
        ?string $note = null,
        ?\App\Models\Supplier $supplier = null,
        ?int $purchaseReceiptId = null,
    ): StockMovement {
        $product->stock = $product->stock + $delta;
        $product->save();

        return StockMovement::query()->create([
            'product_id' => $product->id,
            'order_id' => $order?->id,
            'supplier_id' => $supplier?->id,
            'purchase_receipt_id' => $purchaseReceiptId,
            'user_id' => $admin?->id,
            'quantity_change' => $delta,
            'stock_after' => $product->stock,
            'reason' => $reason,
            'note' => $note,
        ]);
    }

    /**
     * product_id => quantité totale, triés par id (ordre de verrouillage stable).
     * Les packs sont remplacés par leurs composants (quantité du pack x quantité du composant).
     *
     * @return array<int, int>
     */
    private function productQuantities(Order $order, bool $strict = false): array
    {
        $types = array_unique([Product::class, (new Product)->getMorphClass()]);

        $direct = $order->items()
            ->whereIn('itemable_type', $types)
            ->get()
            ->groupBy('itemable_id')
            ->map(fn ($lines) => (int) $lines->sum('quantity'))
            ->all();

        if ($direct === []) {
            return [];
        }

        $bundles = Product::query()
            ->without(['images', 'category'])
            ->whereIn('id', array_keys($direct))
            ->where('kind', 'bundle')
            ->get(['id', 'name', 'name_en', 'kind'])
            ->keyBy('id');

        $parts = $bundles->isEmpty()
            ? collect()
            : DB::table('product_bundle_items')->whereIn('bundle_id', $bundles->keys()->all())->get()->groupBy('bundle_id');

        $result = [];
        foreach ($direct as $id => $qty) {
            $id = (int) $id;

            if (! $bundles->has($id)) {
                $result[$id] = ($result[$id] ?? 0) + $qty;

                continue;
            }

            $components = $parts->get($id, collect());
            if ($components->isEmpty()) {
                if ($strict) {
                    throw new InsufficientStockException($bundles->get($id)->localizedName(), $id, 0, $qty);
                }

                continue;
            }

            foreach ($components as $c) {
                $cid = (int) $c->component_id;
                $result[$cid] = ($result[$cid] ?? 0) + $qty * (int) $c->quantity;
            }
        }

        ksort($result);

        return $result;
    }

    private function orderHasBundle(Order $order): bool
    {
        $types = array_unique([Product::class, (new Product)->getMorphClass()]);
        $ids = $order->items()->whereIn('itemable_type', $types)->pluck('itemable_id')->all();

        return $ids !== []
            && Product::query()->without(['images', 'category'])->whereIn('id', $ids)->where('kind', 'bundle')->exists();
    }

    /**
     * Stock actuellement détenu par la commande, d'après ses mouvements
     * (réservations moins libérations). product_id => quantité.
     *
     * @return array<int, int>
     */
    private function heldQuantities(Order $order): array
    {
        $reasons = array_map(
            fn (StockMovementReason $r) => $r->value,
            [StockMovementReason::Reserve, StockMovementReason::Release, StockMovementReason::Cancel, StockMovementReason::Expire],
        );

        $rows = StockMovement::query()
            ->where('order_id', $order->id)
            ->whereIn('reason', $reasons)
            ->selectRaw('product_id, SUM(quantity_change) as net')
            ->groupBy('product_id')
            ->orderBy('product_id')
            ->get();

        $held = [];
        foreach ($rows as $row) {
            $net = (int) $row->net;
            if ($net < 0) {
                $held[(int) $row->product_id] = -$net;
            }
        }

        return $held;
    }

    /** Verrouille les produits dans l'ordre des ids pour éviter les deadlocks. */
    private function lockProducts(array $ids)
    {
        return Product::query()
            ->without('images')
            ->whereIn('id', $ids)
            ->orderBy('id')
            ->lockForUpdate()
            ->get()
            ->keyBy('id');
    }
}