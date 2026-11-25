<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Product;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class ProductSupplierController extends Controller
{
    public function show(Product $product): JsonResponse
    {
        $this->authorize('view', $product);

        return response()->json(['data' => $this->payload($product)]);
    }

    /** Remplace la liste complete des fournisseurs du produit. */
    public function sync(Request $request, Product $product): JsonResponse
    {
        $this->authorize('update', $product);

        $data = $request->validate([
            'suppliers' => ['present', 'array', 'max:50'],
            'suppliers.*.id' => ['required', 'integer', 'distinct', Rule::exists('suppliers', 'id')],
            'suppliers.*.supplier_sku' => ['nullable', 'string', 'max:100'],
            'suppliers.*.cost_price' => ['nullable', 'integer', 'min:0'],
            'suppliers.*.lead_time_days' => ['nullable', 'integer', 'min:0', 'max:365'],
            'suppliers.*.is_primary' => ['sometimes', 'boolean'],
        ]);

        $rows = array_values($data['suppliers']);

        // Un seul fournisseur principal : le premier marque gagne, sinon le premier de la liste.
        $primarySeen = false;
        foreach ($rows as $i => $row) {
            $flag = (bool) ($row['is_primary'] ?? false);
            if ($flag && ! $primarySeen) {
                $primarySeen = true;
                $rows[$i]['is_primary'] = true;
            } else {
                $rows[$i]['is_primary'] = false;
            }
        }
        if (! $primarySeen && $rows !== []) {
            $rows[0]['is_primary'] = true;
        }

        $payload = [];
        foreach ($rows as $row) {
            $payload[(int) $row['id']] = [
                'supplier_sku' => $row['supplier_sku'] ?? null,
                'cost_price' => isset($row['cost_price']) ? (int) $row['cost_price'] : null,
                'lead_time_days' => isset($row['lead_time_days']) ? (int) $row['lead_time_days'] : null,
                'is_primary' => (bool) ($row['is_primary'] ?? false),
            ];
        }

        DB::transaction(fn () => $product->suppliers()->sync($payload));

        return response()->json(['data' => $this->payload($product->refresh())]);
    }

    /** @return array<int, array<string, mixed>> */
    private function payload(Product $product): array
    {
        return $product->suppliers()->get()->map(fn (\App\Models\Supplier $s) => [
            'id' => $s->id,
            'name' => $s->name,
            'contact_name' => $s->contact_name,
            'email' => $s->email,
            'phone' => $s->phone,
            'is_active' => (bool) $s->is_active,
            'supplier_sku' => $s->pivot->supplier_sku,
            'cost_price' => $s->pivot->cost_price === null ? null : (int) $s->pivot->cost_price,
            'lead_time_days' => $s->pivot->lead_time_days === null ? null : (int) $s->pivot->lead_time_days,
            'is_primary' => (bool) $s->pivot->is_primary,
        ])->values()->all();
    }
}
