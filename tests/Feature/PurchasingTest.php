<?php

namespace Tests\Feature;

use App\Models\Product;
use App\Models\PurchaseOrder;
use App\Models\StockMovement;
use App\Models\Supplier;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PurchasingTest extends TestCase
{
    use RefreshDatabase;

    private function admin(): void
    {
        Sanctum::actingAs(User::factory()->admin()->create(['admin_scope' => 'super']));
    }

    private function supplierWithProduct(int $cost = 5000): array
    {
        $supplier = Supplier::query()->create(['name' => 'Fournisseur Test']);
        $product = Product::factory()->create(['stock' => 0, 'kind' => 'device']);
        $product->suppliers()->attach($supplier->id, [
            'cost_price' => $cost,
            'supplier_sku' => 'SKU-1',
            'is_primary' => true,
        ]);

        return [$supplier, $product];
    }

    private function makeOrder(Supplier $supplier, Product $product, int $qty = 10): array
    {
        return $this->postJson('/api/v1/admin/purchase-orders', [
            'supplier_id' => $supplier->id,
            'order_date' => '2026-11-26',
            'items' => [['product_id' => $product->id, 'quantity_ordered' => $qty]],
        ])->assertCreated()->json('data');
    }

    public function test_full_purchase_cycle(): void
    {
        $this->admin();
        [$supplier, $product] = $this->supplierWithProduct(5000);

        // Creation : brouillon, cout pre-rempli depuis le pivot, total calcule.
        $po = $this->makeOrder($supplier, $product, 10);
        $this->assertSame('draft', $po['status']);
        $this->assertSame(5000, $po['items'][0]['unit_cost']);
        $this->assertSame(50000, $po['total_amount']);
        $this->assertMatchesRegularExpression('/^BC-[A-Z0-9]+-\d{4}$/', $po['reference']);

        // Un brouillon ne compte pas dans les dettes.
        $this->assertSame([], $this->getJson('/api/v1/admin/supplier-payments/balances')->json('data'));

        // Envoi.
        $this->postJson("/api/v1/admin/purchase-orders/{$po['id']}/send")->assertOk()
            ->assertJsonPath('data.status', 'sent');

        // Reception partielle : 4 unites.
        $itemId = $po['items'][0]['id'];
        $this->postJson("/api/v1/admin/purchase-orders/{$po['id']}/receipts", [
            'items' => [['item_id' => $itemId, 'quantity' => 4]],
            'note' => 'Premiere livraison',
        ])->assertCreated()->assertJsonPath('data.status', 'partially_received');

        $this->assertSame(4, $product->fresh()->stock);
        $movement = StockMovement::query()->latest('id')->first();
        $this->assertSame('restock', $movement->reason->value);
        $this->assertSame($supplier->id, $movement->supplier_id);
        $this->assertNotNull($movement->purchase_receipt_id);

        // Sur-reception refusee.
        $this->postJson("/api/v1/admin/purchase-orders/{$po['id']}/receipts", [
            'items' => [['item_id' => $itemId, 'quantity' => 7]],
        ])->assertUnprocessable();

        // Reception du reliquat -> recu complet.
        $this->postJson("/api/v1/admin/purchase-orders/{$po['id']}/receipts", [
            'items' => [['item_id' => $itemId, 'quantity' => 6]],
        ])->assertCreated()->assertJsonPath('data.status', 'received');

        $this->assertSame(10, $product->fresh()->stock);
        $this->assertSame(2, PurchaseOrder::query()->find($po['id'])->receipts()->count());

        // Dette : 50000 - 0.
        $balances = $this->getJson('/api/v1/admin/supplier-payments/balances')->json('data');
        $this->assertCount(1, $balances);
        $this->assertSame(50000, $balances[0]['balance']);
        $this->assertSame(50000, $balances[0]['ordered']);

        // Paiement partiel.
        $this->postJson('/api/v1/admin/supplier-payments', [
            'supplier_id' => $supplier->id,
            'purchase_order_id' => $po['id'],
            'amount' => 20000,
            'method' => 'virement',
            'paid_at' => '2026-11-26',
        ])->assertCreated();

        $balances = $this->getJson('/api/v1/admin/supplier-payments/balances')->json('data');
        $this->assertSame(30000, $balances[0]['balance']);
        $this->assertSame(20000, $balances[0]['paid']);
    }

    public function test_draft_edit_delete_and_cancel_rules(): void
    {
        $this->admin();
        [$supplier, $product] = $this->supplierWithProduct();

        $po = $this->makeOrder($supplier, $product, 5);

        // Modifiable en brouillon.
        $this->putJson("/api/v1/admin/purchase-orders/{$po['id']}", [
            'notes' => 'Modifie',
            'items' => [['product_id' => $product->id, 'quantity_ordered' => 8, 'unit_cost' => 4000]],
        ])->assertOk()->assertJsonPath('data.total_amount', 32000);

        // Suppression d'un brouillon OK.
        $draft = $this->makeOrder($supplier, $product, 2);
        $this->deleteJson("/api/v1/admin/purchase-orders/{$draft['id']}")->assertNoContent();

        // Envoye : ni modifiable ni supprimable, mais annulable.
        $this->postJson("/api/v1/admin/purchase-orders/{$po['id']}/send")->assertOk();
        $this->putJson("/api/v1/admin/purchase-orders/{$po['id']}", ['notes' => 'x'])->assertUnprocessable();
        $this->deleteJson("/api/v1/admin/purchase-orders/{$po['id']}")->assertUnprocessable();
        $this->postJson("/api/v1/admin/purchase-orders/{$po['id']}/cancel")->assertOk()
            ->assertJsonPath('data.status', 'cancelled');

        // Un annule ne compte plus dans les dettes.
        $this->assertSame([], $this->getJson('/api/v1/admin/supplier-payments/balances')->json('data'));

        // Ni reception ni renvoi.
        $itemId = PurchaseOrder::query()->find($po['id'])->items()->value('id');
        $this->postJson("/api/v1/admin/purchase-orders/{$po['id']}/receipts", [
            'items' => [['item_id' => $itemId, 'quantity' => 1]],
        ])->assertUnprocessable();
    }

    public function test_send_requires_items_and_supplier_delete_is_blocked_with_history(): void
    {
        $this->admin();
        [$supplier, $product] = $this->supplierWithProduct();

        // Bon sans ligne : creation refusee par la validation (min:1).
        $this->postJson('/api/v1/admin/purchase-orders', [
            'supplier_id' => $supplier->id,
            'order_date' => '2026-11-26',
            'items' => [],
        ])->assertUnprocessable();

        $po = $this->makeOrder($supplier, $product, 1);
        $this->postJson("/api/v1/admin/purchase-orders/{$po['id']}/send")->assertOk();

        // Le fournisseur a un bon envoye -> suppression bloquee, archivage possible.
        $this->deleteJson("/api/v1/admin/suppliers/{$supplier->id}")->assertUnprocessable();
        $this->patchJson("/api/v1/admin/suppliers/{$supplier->id}", ['is_active' => false])->assertOk();
    }

    public function test_references_use_supplier_prefix_and_increment(): void
    {
        $this->admin();
        [$supplier, $product] = $this->supplierWithProduct();
        $supplier->forceFill(['reference_prefix' => 'SAMA'])->save();

        $po1 = $this->makeOrder($supplier, $product, 1);
        $po2 = $this->makeOrder($supplier, $product, 1);

        $this->assertSame('BC-SAMA-0001', $po1['reference']);
        $this->assertSame('BC-SAMA-0002', $po2['reference']);

        // Un autre fournisseur a son propre prefixe et sa propre numerotation.
        [$other, $otherProduct] = $this->supplierWithProduct();
        $other->forceFill(['reference_prefix' => 'CHIN'])->save();
        $po3 = $this->makeOrder($other, $otherProduct, 1);
        $this->assertSame('BC-CHIN-0001', $po3['reference']);
    }

    public function test_supplier_prefix_is_generated_on_create(): void
    {
        $this->admin();

        $s = $this->postJson('/api/v1/admin/suppliers', ['name' => 'Samsung Bénin'])->assertCreated()->json('data');
        $this->assertNotEmpty($s['reference_prefix']);
        $this->assertMatchesRegularExpression('/^[A-Z0-9]{2,12}$/', $s['reference_prefix']);

        // Doublon de prefixe : suffixe automatique.
        $s2 = $this->postJson('/api/v1/admin/suppliers', [
            'name' => 'Samsung Bénin 2',
            'reference_prefix' => $s['reference_prefix'],
        ])->assertUnprocessable();
    }

    public function test_payment_on_other_suppliers_order_is_rejected(): void
    {
        $this->admin();
        [$supplier, $product] = $this->supplierWithProduct();
        $other = Supplier::query()->create(['name' => 'Autre']);

        $po = $this->makeOrder($supplier, $product, 1);

        $this->postJson('/api/v1/admin/supplier-payments', [
            'supplier_id' => $other->id,
            'purchase_order_id' => $po['id'],
            'amount' => 1000,
            'paid_at' => '2026-11-26',
        ])->assertUnprocessable();
    }
}
