<?php

namespace App\Http\Controllers\Admin;

use App\Enums\StockMovementReason;
use App\Http\Controllers\Controller;
use App\Http\Resources\ProductResource;
use App\Models\Product;
use App\Services\StockService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ProductController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $this->authorize('viewAny', Product::class);

        $filter = (string) $request->query('stock', '');
        $threshold = (int) config('shop.low_stock_threshold', 5);

        $products = Product::query()
            ->when(in_array($request->query('kind'), ['device', 'accessory', 'bundle'], true), fn ($q) => $q->where('kind', $request->query('kind')))
            ->when($filter === 'out', fn ($q) => $q->where('stock', '<=', 0))
            ->when($filter === 'low', fn ($q) => $q->where('stock', '>', 0)->where('stock', '<=', $threshold))
            ->when(trim((string) $request->query('q', '')) !== '', function ($q) use ($request): void {
                $like = '%'.mb_strtolower(addcslashes(trim((string) $request->query('q')), '%_\\')).'%';
                $q->where(fn ($x) => $x
                    ->whereRaw('LOWER(name) LIKE ?', [$like])
                    ->orWhereRaw("LOWER(COALESCE(name_en, '')) LIKE ?", [$like])
                    ->orWhereRaw('LOWER(slug) LIKE ?', [$like]));
            })
            ->when(trim((string) $request->query('category', '')) !== '', function ($q) use ($request): void {
                $c = trim((string) $request->query('category'));
                $c === 'none' ? $q->whereNull('category_id') : $q->where('category_id', (int) $c);
            })
            ->when($request->query('published') === '1', fn ($q) => $q->where('is_published', true))
            ->when($request->query('published') === '0', fn ($q) => $q->where('is_published', false))
            ->when($request->query('sort') === 'stock', fn ($q) => $q->orderBy('stock'))
            ->latest('id')
            ->paginate(20);

        return response()->json([
            'data' => ProductResource::collection($products),
            'meta' => [
                'current_page' => $products->currentPage(),
                'last_page' => $products->lastPage(),
                'total' => $products->total(),
                'low_stock_threshold' => $threshold,
                'low_stock_count' => Product::query()->without('images')->where('kind', '!=', 'bundle')->where('stock', '>', 0)->where('stock', '<=', $threshold)->count(),
                'out_of_stock_count' => Product::query()->without('images')->where('kind', '!=', 'bundle')->where('stock', '<=', 0)->count(),
            ],
        ]);
    }

    public function store(Request $request, StockService $stock): JsonResponse
    {
        $this->authorize('create', Product::class);

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'slug' => ['sometimes', 'string', 'max:255', 'unique:products,slug'],
            'description' => ['nullable', 'string'],
            'name_en' => ['nullable', 'string', 'max:255'],
            'description_en' => ['nullable', 'string'],
            'image_link' => ['nullable', 'url:http,https', 'max:2048'],
            'specs' => ['nullable', 'string', 'max:5000'],
            'specs_en' => ['nullable', 'string', 'max:5000'],
            'delivery_info' => ['nullable', 'string', 'max:5000'],
            'delivery_info_en' => ['nullable', 'string', 'max:5000'],
            'price' => ['required', 'integer', 'min:0'],
            'cost_price' => ['nullable', 'integer', 'min:0'],
            'stock' => ['sometimes', 'integer', 'min:0'],
            'is_published' => ['sometimes', 'boolean'],
            'category_id' => ['nullable', 'integer', 'exists:categories,id'],
            'course_id' => ['nullable', 'integer', 'exists:courses,id'],
            'kind' => ['sometimes', Rule::enum(\App\Enums\ProductKind::class)],
        ]);

        if (! isset($validated['slug'])) {
            $validated['slug'] = Str::slug($validated['name']).'-'.Str::random(6);
        }

        $initialStock = (int) ($validated['stock'] ?? 0);
        if (($validated['kind'] ?? null) === 'bundle') {
            $initialStock = 0; // le stock d'un pack est calcule
        }
        $validated['stock'] = 0;

        $product = DB::transaction(function () use ($validated, $initialStock, $stock, $request): Product {
            $product = Product::query()->create($validated);

            if ($initialStock > 0) {
                $stock->adjust($product, $initialStock, StockMovementReason::Initial, $request->user(), 'Stock initial');
            }

            return $product;
        });

        return response()->json([
            'data' => ProductResource::make($product->fresh()),
        ], 201);
    }

    public function courseOptions(): JsonResponse
    {
        $this->authorize('viewAny', Product::class);

        return response()->json([
            'data' => \App\Models\Course::query()->orderBy('title')->get(['id', 'title']),
        ]);
    }

    public function show(Product $product): JsonResponse
    {
        $this->authorize('view', $product);

        return response()->json([
            'data' => ProductResource::make($product),
        ]);
    }

    public function update(Request $request, Product $product): JsonResponse
    {
        $this->authorize('update', $product);

        // 'stock' volontairement absent : il ne change que via adjustStock().
        $validated = $request->validate([
            'name' => ['sometimes', 'string', 'max:255'],
            'slug' => ['sometimes', 'string', 'max:255', Rule::unique('products', 'slug')->ignore($product->id)],
            'description' => ['nullable', 'string'],
            'name_en' => ['nullable', 'string', 'max:255'],
            'description_en' => ['nullable', 'string'],
            'image_link' => ['nullable', 'url:http,https', 'max:2048'],
            'specs' => ['nullable', 'string', 'max:5000'],
            'specs_en' => ['nullable', 'string', 'max:5000'],
            'delivery_info' => ['nullable', 'string', 'max:5000'],
            'delivery_info_en' => ['nullable', 'string', 'max:5000'],
            'price' => ['sometimes', 'integer', 'min:0'],
            'cost_price' => ['nullable', 'integer', 'min:0'],
            'is_published' => ['sometimes', 'boolean'],
            'category_id' => ['nullable', 'integer', 'exists:categories,id'],
            'course_id' => ['nullable', 'integer', 'exists:courses,id'],
            'kind' => ['sometimes', Rule::enum(\App\Enums\ProductKind::class)],
        ]);

        if (! empty($validated['image_link']) && $product->image_path) {
            \App\Support\FileStorage::deletePublic($product->image_path, $product->image_disk);
            $validated['image_path'] = null;
        }

        $product->update($validated);

        return response()->json([
            'data' => ProductResource::make($product->fresh()),
        ]);
    }

    public function adjustStock(Request $request, Product $product, StockService $stock): JsonResponse
    {
        $this->authorize('update', $product);

        $data = $request->validate([
            'reason' => ['required', Rule::in(['restock', 'damage', 'inventory', 'adjustment'])],
            'quantity' => ['required', 'integer'],
            'note' => ['nullable', 'string', 'max:500', 'required_if:reason,adjustment'],
            'supplier_id' => ['nullable', 'integer', 'exists:suppliers,id'],
        ]);

        $reason = StockMovementReason::from($data['reason']);
        $qty = (int) $data['quantity'];
        $supplier = isset($data['supplier_id']) ? \App\Models\Supplier::query()->find($data['supplier_id']) : null;

        $invalid = match ($reason) {
            StockMovementReason::Restock, StockMovementReason::Damage => $qty < 1,
            StockMovementReason::Inventory => $qty < 0,
            StockMovementReason::Adjustment => $qty === 0,
            default => true,
        };

        if ($invalid) {
            throw ValidationException::withMessages(['quantity' => 'Quantité invalide pour ce motif.']);
        }

        $admin = $request->user();
        $note = $data['note'] ?? null;

        $movement = match ($reason) {
            StockMovementReason::Restock => $stock->adjust($product, $qty, $reason, $admin, $note, $supplier),
            StockMovementReason::Damage => $stock->adjust($product, -$qty, $reason, $admin, $note),
            StockMovementReason::Adjustment => $stock->adjust($product, $qty, $reason, $admin, $note),
            StockMovementReason::Inventory => $stock->setTo($product, $qty, $reason, $admin, $note),
        };

        return response()->json([
            'data' => ProductResource::make($product->fresh()),
            'movement' => [
                'id' => $movement->id,
                'quantity_change' => $movement->quantity_change,
                'stock_after' => $movement->stock_after,
            ],
        ]);
    }

    public function stockMovements(Product $product): JsonResponse
    {
        $this->authorize('view', $product);

        $movements = $product->stockMovements()
            ->with(['user:id,name', 'order:id,payment_transaction_id', 'supplier:id,name'])
            ->paginate(30);

        return response()->json([
            'data' => $movements->getCollection()->map(fn ($m) => [
                'id' => $m->id,
                'reason' => $m->reason->value,
                'quantity_change' => $m->quantity_change,
                'stock_after' => $m->stock_after,
                'note' => $m->note,
                'admin' => $m->user?->name,
                'supplier' => $m->supplier?->name,
                'order_id' => $m->order_id,
                'order_ref' => $m->order?->payment_transaction_id,
                'created_at' => $m->created_at?->toIso8601String(),
            ])->values(),
            'meta' => [
                'current_page' => $movements->currentPage(),
                'last_page' => $movements->lastPage(),
                'total' => $movements->total(),
            ],
        ]);
    }

    public function uploadImage(Request $request, Product $product): JsonResponse
    {
        $this->authorize('update', $product);

        $request->validate([
            'image' => ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
        ]);

        if ($product->image_path) {
            \App\Support\FileStorage::deletePublic($product->image_path, $product->image_disk);
        }

        $path = \App\Support\ImageProcessor::store($request->file('image'), 'products');
        $product->update(['image_path' => $path, 'image_disk' => \App\Support\MediaDisk::name(), 'image_link' => null]);

        return response()->json(['data' => ProductResource::make($product->fresh())]);
    }

    public function removeImage(Product $product): JsonResponse
    {
        $this->authorize('update', $product);

        if ($product->image_path) {
            \App\Support\FileStorage::deletePublic($product->image_path, $product->image_disk);
        }

        $product->update(['image_path' => null, 'image_link' => null]);

        return response()->json(['data' => ProductResource::make($product->fresh())]);
    }

    public function addGalleryImage(Request $request, Product $product): JsonResponse
    {
        $this->authorize('update', $product);

        $request->validate([
            'image' => ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:4096'],
        ]);

        abort_if($product->images()->count() >= 12, 422, 'Maximum 12 images supplementaires.');

        $path = \App\Support\ImageProcessor::store($request->file('image'), 'products');
        $product->images()->create([
            'path' => $path,
            'disk' => \App\Support\MediaDisk::name(),
            'position' => (int) $product->images()->max('position') + 1,
        ]);

        return response()->json(['data' => ProductResource::make($product->fresh())]);
    }

    public function removeGalleryImage(Product $product, \App\Models\ProductImage $image): JsonResponse
    {
        $this->authorize('update', $product);

        abort_unless($image->product_id === $product->id, 404);

        if ($image->path) {
            \App\Support\FileStorage::deletePublic($image->path, $image->disk);
        }

        $image->delete();

        return response()->json(['data' => ProductResource::make($product->fresh())]);
    }

    /** Recoit la liste complete des ids de la galerie dans le nouvel ordre. */
    public function reorderGallery(Request $request, Product $product): JsonResponse
    {
        $this->authorize('update', $product);

        $data = $request->validate([
            'ids' => ['required', 'array', 'min:1'],
            'ids.*' => ['integer'],
        ]);

        DB::transaction(function () use ($data, $product): void {
            foreach (array_values($data['ids']) as $i => $id) {
                \App\Models\ProductImage::query()
                    ->where('product_id', $product->id)
                    ->whereKey($id)
                    ->update(['position' => $i + 1]);
            }
        });

        return response()->json(['data' => ProductResource::make($product->fresh())]);
    }

    /** Echange l'image principale avec une image de la galerie (aucun fichier n'est supprime). */
    public function setCover(Product $product, \App\Models\ProductImage $image): JsonResponse
    {
        $this->authorize('update', $product);
        abort_unless($image->product_id === $product->id, 404);

        DB::transaction(function () use ($product, $image): void {
            $had = filled($product->image_path) || filled($product->image_link);
            $old = [
                'path' => $product->image_path,
                'disk' => $product->image_disk,
                'link' => $product->image_link,
            ];

            // Mise a jour par requete : evite le hook qui supprime l'ancien fichier
            Product::query()->whereKey($product->id)->update([
                'image_path' => $image->path,
                'image_disk' => $image->disk,
                'image_link' => $image->link,
            ]);

            if ($had) {
                $image->forceFill($old)->save();
            } else {
                \App\Models\ProductImage::query()->whereKey($image->id)->delete();
            }
        });

        return response()->json(['data' => ProductResource::make($product->fresh())]);
    }

    public function destroy(Product $product): JsonResponse
    {
        $this->authorize('delete', $product);

        // Supprimer un produit déjà commandé casserait l'historique des commandes.
        if ($product->orderItems()->exists()) {
            return response()->json([
                'message' => 'Ce produit figure dans des commandes : masque-le plutôt que de le supprimer.',
            ], 422);
        }

        if ($product->image_path) {
            \App\Support\FileStorage::deletePublic($product->image_path, $product->image_disk);
        }

        foreach ($product->images as $image) {
            if ($image->path) {
                \App\Support\FileStorage::deletePublic($image->path, $image->disk);
            }
        }

        $product->delete();

        return response()->json(null, 204);
    }
}