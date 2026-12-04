<?php

namespace App\Http\Controllers\Admin;

use App\Enums\PurchaseOrderStatus;
use App\Http\Controllers\Controller;
use App\Models\PurchaseOrder;
use App\Notifications\PurchaseOrderSentNotification;
use App\Services\ActivityLogger;
use App\Services\PurchaseOrderPdf;
use App\Services\PurchasingService;
use App\Services\ShopSettings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Notification;
use Illuminate\Validation\Rule;

class PurchaseOrderController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $request->validate([
            'status' => ['nullable', Rule::in(array_column(PurchaseOrderStatus::cases(), 'value'))],
            'supplier_id' => ['nullable', 'integer', 'exists:suppliers,id'],
            'q' => ['nullable', 'string', 'max:100'],
        ]);

        $orders = PurchaseOrder::query()
            ->with([
                'supplier:id,name',
                'creator:id,name',
                'items.product:id,name,slug,image_path',
            ])
            ->when($request->query('status'), fn ($q, $s) => $q->where('status', $s))
            ->when($request->query('supplier_id'), fn ($q, $s) => $q->where('supplier_id', $s))
            ->when(trim((string) $request->query('q', '')) !== '', function ($q) use ($request): void {
                $like = '%'.addcslashes(trim((string) $request->query('q')), '%_\\').'%';
                $q->where('reference', 'like', $like)
                    ->orWhereHas('supplier', fn ($s) => $s->where('name', 'like', $like));
            })
            ->latest('id')
            ->paginate(20);

        return response()->json([
            'data' => $orders->getCollection()->map(fn (PurchaseOrder $po) => $this->row($po))->values(),
            'meta' => [
                'current_page' => $orders->currentPage(),
                'last_page' => $orders->lastPage(),
                'total' => $orders->total(),
            ],
        ]);
    }

    public function show(PurchaseOrder $purchaseOrder): JsonResponse
    {
        return response()->json(['data' => $this->detail($purchaseOrder->loadMissing([
            'supplier', 'creator', 'items.product', 'receipts.items', 'receipts.user:id,name', 'payments',
        ]))]);
    }

    public function store(Request $request, PurchasingService $purchasing, ActivityLogger $activity): JsonResponse
    {
        $data = $request->validate([
            'supplier_id' => ['required', 'integer', 'exists:suppliers,id'],
            'order_date' => ['required', 'date_format:Y-m-d'],
            'expected_date' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:order_date'],
            'notes' => ['nullable', 'string', 'max:5000'],
            'items' => ['present', 'array', 'min:1', 'max:200'],
            'items.*.product_id' => ['required', 'integer', 'distinct', 'exists:products,id'],
            'items.*.quantity_ordered' => ['required', 'integer', 'min:1', 'max:100000'],
            'items.*.unit_cost' => ['nullable', 'integer', 'min:0'],
            'items.*.supplier_sku' => ['nullable', 'string', 'max:100'],
        ]);

        $supplier = \App\Models\Supplier::query()->findOrFail($data['supplier_id']);

        // La reference est unique : on reessaie au cas ou deux admins creent en meme temps.
        $attempts = 0;
        do {
            try {
                $po = PurchaseOrder::query()->create([
                    'reference' => $purchasing->nextReference($supplier),
                    'supplier_id' => $supplier->id,
                    'status' => PurchaseOrderStatus::Draft,
                    'order_date' => $data['order_date'],
                    'expected_date' => $data['expected_date'] ?? null,
                    'notes' => $data['notes'] ?? null,
                    'created_by' => $request->user()?->id,
                ]);
                break;
            } catch (\Illuminate\Database\QueryException $e) {
                if (++$attempts >= 3) {
                    throw $e;
                }
            }
        } while (true);

        $purchasing->syncItems($po, $data['items']);
        $activity->log($request->user(), 'purchase_order.created', $po, [
            'reference' => $po->reference,
            'supplier_id' => $po->supplier_id,
            'items_count' => count($data['items']),
        ]);

        return response()->json(['data' => $this->detail($po->fresh(['supplier', 'creator', 'items.product']))], 201);
    }

    /** Mise a jour complete : uniquement en brouillon. */
    public function update(Request $request, PurchaseOrder $purchaseOrder, PurchasingService $purchasing, ActivityLogger $activity): JsonResponse
    {
        if ($purchaseOrder->status !== PurchaseOrderStatus::Draft) {
            return response()->json(['message' => 'Seul un brouillon peut etre modifie.'], 422);
        }

        $data = $request->validate([
            'supplier_id' => ['sometimes', 'integer', 'exists:suppliers,id'],
            'order_date' => ['sometimes', 'date_format:Y-m-d'],
            'expected_date' => ['nullable', 'date_format:Y-m-d'],
            'notes' => ['nullable', 'string', 'max:5000'],
            'items' => ['sometimes', 'present', 'array', 'min:1', 'max:200'],
            'items.*.product_id' => ['required_with:items', 'integer', 'distinct', 'exists:products,id'],
            'items.*.quantity_ordered' => ['required_with:items', 'integer', 'min:1', 'max:100000'],
            'items.*.unit_cost' => ['nullable', 'integer', 'min:0'],
            'items.*.supplier_sku' => ['nullable', 'string', 'max:100'],
        ]);

        $po = \Illuminate\Support\Facades\DB::transaction(function () use ($purchaseOrder, $data, $purchasing): PurchaseOrder {
            $locked = PurchaseOrder::query()->lockForUpdate()->findOrFail($purchaseOrder->id);
            if ($locked->status !== PurchaseOrderStatus::Draft) {
                throw \Illuminate\Validation\ValidationException::withMessages(['status' => 'Seul un brouillon peut etre modifie.']);
            }
            $locked->update(collect($data)->only(['supplier_id', 'order_date', 'expected_date', 'notes'])->all());
            if (isset($data['items'])) {
                $purchasing->syncItems($locked, $data['items']);
            }

            return $locked->fresh();
        });

        $activity->log($request->user(), 'purchase_order.updated', $po, ['reference' => $po->reference]);

        return response()->json(['data' => $this->detail($po->loadMissing(['supplier', 'creator', 'items.product']))]);
    }

    public function destroy(Request $request, PurchaseOrder $purchaseOrder, ActivityLogger $activity): JsonResponse
    {
        if ($purchaseOrder->status !== PurchaseOrderStatus::Draft) {
            return response()->json(['message' => 'Seul un brouillon peut etre supprime. Annulez le bon pour conserver l\'historique.'], 422);
        }

        $activity->log($request->user(), 'purchase_order.deleted', null, [
            'reference' => $purchaseOrder->reference,
            'supplier_id' => $purchaseOrder->supplier_id,
        ]);
        $purchaseOrder->delete();

        return response()->json(null, 204);
    }

    public function send(Request $request, PurchaseOrder $purchaseOrder, PurchasingService $purchasing, ActivityLogger $activity): JsonResponse
    {
        $po = $purchasing->send($purchaseOrder);
        $emailed = $this->notifySupplier($po, $request);
        $activity->log($request->user(), 'purchase_order.sent', $po, ['reference' => $po->reference, 'emailed' => $emailed]);

        return response()->json([
            'data' => $this->detail($po->loadMissing(['supplier', 'creator', 'items.product'])),
            'meta' => ['emailed' => $emailed],
        ]);
    }

    /** E-mail au fournisseur avec le PDF joint. Ne bloque jamais le passage a "envoye". */
    private function notifySupplier(PurchaseOrder $po, Request $request): string
    {
        $email = trim((string) ($po->supplier?->email ?? ''));
        if ($email === '') {
            return 'no_email';
        }

        try {
            $lang = $request->user()?->locale === 'en' ? 'en' : 'fr';
            Notification::route('mail', $email)->notify(new PurchaseOrderSentNotification($po, $lang));

            return 'queued';
        } catch (\Throwable $e) {
            report($e);

            return 'failed';
        }
    }

    /** Renvoi a la demande de l'e-mail fournisseur avec le PDF joint. */
    public function email(Request $request, PurchaseOrder $purchaseOrder): JsonResponse
    {
        $po = $purchaseOrder->loadMissing(['supplier', 'creator', 'items.product']);
        $emailed = $this->notifySupplier($po, $request);

        return response()->json([
            'data' => $this->detail($po),
            'meta' => ['emailed' => $emailed],
        ]);
    }

    public function cancel(Request $request, PurchaseOrder $purchaseOrder, PurchasingService $purchasing, ActivityLogger $activity): JsonResponse
    {
        $po = $purchasing->cancel($purchaseOrder);
        $activity->log($request->user(), 'purchase_order.cancelled', $po, ['reference' => $po->reference]);

        return response()->json(['data' => $this->detail($po->loadMissing(['supplier', 'creator', 'items.product']))]);
    }

    public function pdf(Request $request, PurchaseOrder $purchaseOrder, PurchaseOrderPdf $pdfs): Response
    {
        $po = $purchaseOrder->loadMissing([
            'supplier', 'creator', 'items.product', 'receipts.items', 'receipts.user:id,name', 'payments',
        ]);
        $lang = $request->user()?->locale === 'en' ? 'en' : 'fr';

        return response($pdfs->output($po, $lang), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="'.$pdfs->filename($po).'"',
        ]);
    }

    /** @return array<string, mixed> */
    private function row(PurchaseOrder $po): array
    {
        return [
            'id' => $po->id,
            'reference' => $po->reference,
            'status' => $po->status->value,
            'status_label' => $po->status->label(),
            'order_date' => $po->order_date?->toDateString(),
            'expected_date' => $po->expected_date?->toDateString(),
            'total_amount' => (int) $po->total_amount,
            'supplier' => $po->supplier ? ['id' => $po->supplier->id, 'name' => $po->supplier->name] : null,
            'created_by' => $po->creator?->name,
            'items_count' => $po->relationLoaded('items') ? $po->items->count() : null,
            'units_ordered' => $po->relationLoaded('items') ? (int) $po->items->sum('quantity_ordered') : null,
            'units_received' => $po->relationLoaded('items') ? (int) $po->items->sum('quantity_received') : null,
            'notes' => $po->notes,
            'created_at' => $po->created_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private function detail(PurchaseOrder $po): array
    {
        $base = $this->row($po);

        // Coordonnees completes du fournisseur pour l'impression du bon.
        if ($po->supplier) {
            $s = $po->supplier;
            $base['supplier'] = [
                'id' => $s->id,
                'name' => $s->name,
                'contact_name' => $s->contact_name,
                'email' => $s->email,
                'phone' => $s->phone,
                'address' => $s->address,
                'city' => $s->city,
                'country' => $s->country,
            ];
        }

        return $base + [
            'items' => $po->items->sortBy('id')->map(fn ($i) => [
                'id' => $i->id,
                'product_id' => $i->product_id,
                'product_name' => $i->product_name,
                'product_slug' => $i->product?->slug,
                'supplier_sku' => $i->supplier_sku,
                'quantity_ordered' => $i->quantity_ordered,
                'quantity_received' => $i->quantity_received,
                'remaining' => $i->remaining(),
                'unit_cost' => $i->unit_cost === null ? null : (int) $i->unit_cost,
                'line_total' => $i->quantity_ordered * (int) ($i->unit_cost ?? 0),
            ])->values(),
            'receipts' => $po->receipts->sortByDesc('id')->map(fn ($r) => [
                'id' => $r->id,
                'note' => $r->note,
                'received_by' => $r->user?->name,
                'created_at' => $r->created_at?->toIso8601String(),
                'items' => $r->items->map(fn ($ri) => [
                    'id' => $ri->id,
                    'product_name' => $ri->product_name,
                    'quantity' => $ri->quantity,
                    'unit_cost' => $ri->unit_cost === null ? null : (int) $ri->unit_cost,
                ])->values(),
            ])->values(),
            'payments' => $po->payments->sortByDesc('id')->map(fn ($p) => [
                'id' => $p->id,
                'amount' => (int) $p->amount,
                'method' => $p->method,
                'paid_at' => $p->paid_at?->toDateString(),
                'note' => $p->note,
                'created_by' => $p->creator?->name,
            ])->values(),
            'received_amount' => $po->receivedAmount(),
            'seller' => app(ShopSettings::class)->seller(),
            'editable' => $po->status === PurchaseOrderStatus::Draft,
        ];
    }
}
