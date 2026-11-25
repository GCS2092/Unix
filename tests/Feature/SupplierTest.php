<?php

namespace Tests\Feature;

use App\Models\Product;
use App\Models\Supplier;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class SupplierTest extends TestCase
{
    use RefreshDatabase;

    private function admin(): void
    {
        Sanctum::actingAs(User::factory()->admin()->create(['admin_scope' => 'super']));
    }

    public function test_regular_user_is_forbidden(): void
    {
        Sanctum::actingAs(User::factory()->create());
        $this->getJson('/api/v1/admin/suppliers')->assertForbidden();
    }

    public function test_crud_and_product_link(): void
    {
        $this->admin();

        $s = $this->postJson('/api/v1/admin/suppliers', [
            'name' => 'Fournisseur Test',
            'email' => 'contact@fournisseur.test',
            'phone' => '+229 00 00 00',
        ])->assertCreated()->json('data');

        $this->assertSame('Fournisseur Test', $s['name']);
        $this->assertTrue($s['is_active']);

        $this->patchJson("/api/v1/admin/suppliers/{$s['id']}", ['is_active' => false])
            ->assertOk()->assertJsonPath('data.is_active', false);

        $product = Product::factory()->create();

        $this->putJson("/api/v1/admin/products/{$product->slug}/suppliers", [
            'suppliers' => [
                ['id' => $s['id'], 'supplier_sku' => 'REF-1', 'cost_price' => 12000, 'lead_time_days' => 10, 'is_primary' => true],
            ],
        ])->assertOk()->assertJsonPath('data.0.is_primary', true);

        $this->assertSame(1, $product->suppliers()->count());
        $this->assertSame(1, Supplier::query()->find($s['id'])->products()->count());

        // Un seul fournisseur principal, meme si plusieurs sont marques.
        $s2 = Supplier::query()->create(['name' => 'Second']);
        $this->putJson("/api/v1/admin/products/{$product->slug}/suppliers", [
            'suppliers' => [
                ['id' => $s['id'], 'is_primary' => true],
                ['id' => $s2->id, 'is_primary' => true],
            ],
        ])->assertOk();

        $primaries = $product->suppliers()->wherePivot('is_primary', true)->count();
        $this->assertSame(1, $primaries);

        // Supprimer le fournisseur detache le produit sans erreur.
        $this->deleteJson("/api/v1/admin/suppliers/{$s['id']}")->assertNoContent();
        $this->assertSame(1, $product->suppliers()->count());
    }

    public function test_supplier_side_attach_update_and_detach(): void
    {
        $this->admin();

        $s = Supplier::query()->create(['name' => 'Fournisseur Test']);
        $s2 = Supplier::query()->create(['name' => 'Autre Fournisseur']);
        $product = Product::factory()->create();

        // Attache depuis la fiche fournisseur.
        $this->putJson("/api/v1/admin/suppliers/{$s->id}/products/{$product->slug}", [
            'supplier_sku' => 'SKU-9',
            'cost_price' => 8000,
            'is_primary' => true,
        ])->assertOk()->assertJsonPath('data.0.is_primary', true);

        // Second fournisseur aussi principal -> le premier perd le statut.
        $this->putJson("/api/v1/admin/suppliers/{$s2->id}/products/{$product->slug}", [
            'is_primary' => true,
        ])->assertOk();

        $this->assertSame(1, $product->suppliers()->wherePivot('is_primary', true)->count());
        $this->assertTrue($product->suppliers()->where('suppliers.id', $s2->id)->first()->pivot->is_primary == true);

        // Mise a jour partielle : le prix d'achat change, la reference est conservee.
        $this->putJson("/api/v1/admin/suppliers/{$s->id}/products/{$product->slug}", [
            'cost_price' => 7500,
        ])->assertOk();
        $pivot = $product->suppliers()->where('suppliers.id', $s->id)->first()->pivot;
        $this->assertSame('SKU-9', $pivot->supplier_sku);
        $this->assertSame(7500, (int) $pivot->cost_price);

        // Detacher le principal : le fournisseur restant devient principal.
        $this->deleteJson("/api/v1/admin/suppliers/{$s2->id}/products/{$product->slug}")->assertOk();
        $this->assertTrue($product->suppliers()->where('suppliers.id', $s->id)->first()->pivot->is_primary == true);
        $this->assertSame(1, $product->suppliers()->count());
    }

    public function test_restock_movement_keeps_supplier(): void
    {
        $this->admin();

        $s = Supplier::query()->create(['name' => 'Fournisseur Test']);
        $product = Product::factory()->create(['stock' => 0]);

        $this->postJson("/api/v1/admin/products/{$product->slug}/stock", [
            'reason' => 'restock',
            'quantity' => 5,
            'supplier_id' => $s->id,
        ])->assertOk();

        $movement = $product->stockMovements()->latest('id')->first();
        $this->assertSame($s->id, $movement->supplier_id);
        $this->assertSame(5, $product->fresh()->stock);
    }
}
