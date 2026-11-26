<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\Supplier;
use App\Services\ActivityLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class SupplierController extends Controller
{
    public function index(): JsonResponse
    {
        $rows = Supplier::query()
            ->withCount('products')
            ->with(['products' => fn ($q) => $q->without(['images', 'category'])->select('products.id', 'name', 'slug')
                ->withPivot(['supplier_sku', 'cost_price', 'lead_time_days', 'is_primary'])])
            ->orderBy('name')
            ->orderBy('id')
            ->get()
            ->map(fn (Supplier $s) => $this->row($s))->values();

        return response()->json(['data' => $rows]);
    }

    public function show(Supplier $supplier): JsonResponse
    {
        return response()->json(['data' => $this->row($supplier->loadCount('products')->load(['products' => fn ($q) => $q->without(['images', 'category'])->select('products.id', 'name', 'slug')
            ->withPivot(['supplier_sku', 'cost_price', 'lead_time_days', 'is_primary'])]))]);
    }

    public function store(Request $request, ActivityLogger $activity): JsonResponse
    {
        $data = $request->validate($this->rules());
        $data['reference_prefix'] = $data['reference_prefix']
            ?? Supplier::generateReferencePrefix($data['name']);
        $supplier = Supplier::query()->create($data);
        $activity->log($request->user(), 'supplier.created', $supplier, $data);

        return response()->json(['data' => $this->row($supplier->fresh()->loadCount('products'))], 201);
    }

    public function update(Request $request, Supplier $supplier, ActivityLogger $activity): JsonResponse
    {
        $data = $request->validate($this->rules(partial: true, supplier: $supplier));
        $supplier->update($data);
        $activity->log($request->user(), 'supplier.updated', $supplier, $data);

        return response()->json(['data' => $this->row($supplier->loadCount('products'))]);
    }

    /** Les liaisons produit_fournisseur sont nettoyees par la cle etrangere. */
    public function destroy(Request $request, Supplier $supplier, ActivityLogger $activity): JsonResponse
    {
        // Historique financier ou de stock : on archive (is_active = false) plutot que supprimer.
        if ($supplier->hasHistory()) {
            return response()->json([
                'message' => 'Ce fournisseur a un historique (achats, paiements ou mouvements de stock). Archivez-le (statut inactif) pour conserver les donnees.',
            ], 422);
        }

        $activity->log($request->user(), 'supplier.deleted', null, [
            'name' => $supplier->name,
            'products_count' => $supplier->products()->count(),
        ]);
        $supplier->delete();

        return response()->json(null, 204);
    }

    /** @return array<string, mixed> */
    private function row(Supplier $s): array
    {
        return [
            'id' => $s->id,
            'name' => $s->name,
            'reference_prefix' => $s->reference_prefix,
            'contact_name' => $s->contact_name,
            'email' => $s->email,
            'phone' => $s->phone,
            'address' => $s->address,
            'city' => $s->city,
            'country' => $s->country,
            'notes' => $s->notes,
            'is_active' => (bool) $s->is_active,
            'products_count' => (int) ($s->products_count ?? $s->products()->count()),
            'products' => $s->relationLoaded('products')
                ? $s->products->map(fn (Product $p) => [
                    'id' => $p->id,
                    'name' => $p->name,
                    'slug' => $p->slug,
                    'supplier_sku' => $p->pivot->supplier_sku,
                    'cost_price' => $p->pivot->cost_price === null ? null : (int) $p->pivot->cost_price,
                    'lead_time_days' => $p->pivot->lead_time_days === null ? null : (int) $p->pivot->lead_time_days,
                    'is_primary' => (bool) $p->pivot->is_primary,
                ])->values()->all()
                : [],
        ];
    }

    /** @return array<string, mixed> */
    private function rules(bool $partial = false, ?Supplier $supplier = null): array
    {
        $req = $partial ? 'sometimes' : 'required';

        return [
            'name' => [$req, 'string', 'max:255'],
            'reference_prefix' => ['nullable', 'string', 'min:2', 'max:12', 'regex:/^[A-Za-z0-9]+$/', Rule::unique('suppliers', 'reference_prefix')->ignore($supplier?->id)],
            'contact_name' => ['nullable', 'string', 'max:255'],
            'email' => ['nullable', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'max:50'],
            'address' => ['nullable', 'string', 'max:500'],
            'city' => ['nullable', 'string', 'max:120'],
            'country' => ['nullable', 'string', 'max:120'],
            'notes' => ['nullable', 'string', 'max:5000'],
            'is_active' => ['sometimes', 'boolean'],
        ];
    }
}
