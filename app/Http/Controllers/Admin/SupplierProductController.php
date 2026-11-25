<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\Supplier;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Liaison produit <-> fournisseur geree depuis la fiche fournisseur. */
class SupplierProductController extends Controller
{
    /** Attache ou met a jour le pivot (reference, cout, delai, principal). */
    public function attach(Request $request, Supplier $supplier, Product $product): JsonResponse
    {
        $this->authorize('update', $product);

        $data = $request->validate([
            'supplier_sku' => ['nullable', 'string', 'max:100'],
            'cost_price' => ['nullable', 'integer', 'min:0'],
            'lead_time_days' => ['nullable', 'integer', 'min:0', 'max:365'],
            'is_primary' => ['sometimes', 'boolean'],
        ]);

        DB::transaction(function () use ($supplier, $product, $data): void {
            $existing = DB::table('product_supplier')
                ->where('product_id', $product->id)
                ->where('supplier_id', $supplier->id)
                ->first();

            // Les champs absents conservent leur valeur actuelle.
            $pivot = [
                'supplier_sku' => array_key_exists('supplier_sku', $data) ? $data['supplier_sku'] : $existing?->supplier_sku,
                'cost_price' => array_key_exists('cost_price', $data) ? ($data['cost_price'] === null ? null : (int) $data['cost_price']) : $existing?->cost_price,
                'lead_time_days' => array_key_exists('lead_time_days', $data) ? ($data['lead_time_days'] === null ? null : (int) $data['lead_time_days']) : $existing?->lead_time_days,
                'is_primary' => array_key_exists('is_primary', $data) ? (bool) $data['is_primary'] : (bool) ($existing?->is_primary ?? false),
            ];

            if ($pivot['is_primary']) {
                // Un seul fournisseur principal par produit.
                DB::table('product_supplier')
                    ->where('product_id', $product->id)
                    ->where('supplier_id', '!=', $supplier->id)
                    ->update(['is_primary' => false]);
            }

            $product->suppliers()->syncWithoutDetaching([$supplier->id => $pivot]);
        });

        return response()->json(['data' => $this->products($supplier->fresh())]);
    }

    public function detach(Supplier $supplier, Product $product): JsonResponse
    {
        $this->authorize('update', $product);

        DB::transaction(function () use ($supplier, $product): void {
            $wasPrimary = DB::table('product_supplier')
                ->where('product_id', $product->id)
                ->where('supplier_id', $supplier->id)
                ->where('is_primary', true)
                ->exists();

            $product->suppliers()->detach($supplier->id);

            // Si c'etait le principal, le premier fournisseur restant prend le relais.
            if ($wasPrimary) {
                $next = DB::table('product_supplier')
                    ->where('product_id', $product->id)
                    ->orderBy('id')
                    ->value('supplier_id');
                if ($next !== null) {
                    DB::table('product_supplier')
                        ->where('product_id', $product->id)
                        ->where('supplier_id', $next)
                        ->update(['is_primary' => true]);
                }
            }
        });

        return response()->json(['data' => $this->products($supplier->fresh())]);
    }

    /** @return array<int, array<string, mixed>> */
    private function products(Supplier $supplier): array
    {
        return $supplier->products()
            ->get(['products.id', 'name', 'slug'])
            ->map(fn (Product $p) => [
                'id' => $p->id,
                'name' => $p->name,
                'slug' => $p->slug,
                'supplier_sku' => $p->pivot->supplier_sku,
                'cost_price' => $p->pivot->cost_price === null ? null : (int) $p->pivot->cost_price,
                'lead_time_days' => $p->pivot->lead_time_days === null ? null : (int) $p->pivot->lead_time_days,
                'is_primary' => (bool) $p->pivot->is_primary,
            ])->values()->all();
    }
}
