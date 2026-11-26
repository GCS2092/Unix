<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\PurchaseOrder;
use App\Models\Supplier;
use App\Models\SupplierPayment;
use App\Services\ActivityLogger;
use App\Services\PurchasingService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SupplierPaymentController extends Controller
{
    /** Soldes par fournisseur (dettes). */
    public function balances(PurchasingService $purchasing): JsonResponse
    {
        return response()->json(['data' => $purchasing->balances()]);
    }

    public function index(Request $request): JsonResponse
    {
        $request->validate([
            'supplier_id' => ['nullable', 'integer', 'exists:suppliers,id'],
        ]);

        $payments = SupplierPayment::query()
            ->with(['supplier:id,name', 'purchaseOrder:id,reference', 'creator:id,name'])
            ->when($request->query('supplier_id'), fn ($q, $s) => $q->where('supplier_id', $s))
            ->latest('paid_at')
            ->latest('id')
            ->paginate(30);

        return response()->json([
            'data' => $payments->getCollection()->map(fn (SupplierPayment $p) => $this->row($p))->values(),
            'meta' => [
                'current_page' => $payments->currentPage(),
                'last_page' => $payments->lastPage(),
                'total' => $payments->total(),
            ],
        ]);
    }

    public function store(Request $request, PurchasingService $purchasing, ActivityLogger $activity): JsonResponse
    {
        $data = $request->validate([
            'supplier_id' => ['required', 'integer', 'exists:suppliers,id'],
            'purchase_order_id' => ['nullable', 'integer', 'exists:purchase_orders,id'],
            'amount' => ['required', 'integer', 'min:1'],
            'method' => ['nullable', 'string', 'max:50'],
            'paid_at' => ['nullable', 'date_format:Y-m-d'],
            'note' => ['nullable', 'string', 'max:500'],
        ]);

        $supplier = Supplier::query()->findOrFail($data['supplier_id']);
        $order = isset($data['purchase_order_id']) ? PurchaseOrder::query()->find($data['purchase_order_id']) : null;

        $payment = $purchasing->recordPayment(
            $supplier,
            (int) $data['amount'],
            $order,
            isset($data['paid_at']) ? \Illuminate\Support\Carbon::parse($data['paid_at']) : null,
            $data['method'] ?? null,
            $data['note'] ?? null,
            $request->user(),
        );

        $activity->log($request->user(), 'supplier_payment.created', $payment, [
            'supplier' => $supplier->name,
            'amount' => $payment->amount,
            'purchase_order' => $order?->reference,
        ]);

        return response()->json(['data' => $this->row($payment->loadMissing(['supplier', 'purchaseOrder', 'creator']))], 201);
    }

    public function destroy(Request $request, SupplierPayment $supplierPayment, ActivityLogger $activity): JsonResponse
    {
        $activity->log($request->user(), 'supplier_payment.deleted', null, [
            'supplier_id' => $supplierPayment->supplier_id,
            'amount' => $supplierPayment->amount,
        ]);
        $supplierPayment->delete();

        return response()->json(null, 204);
    }

    /** @return array<string, mixed> */
    private function row(SupplierPayment $p): array
    {
        return [
            'id' => $p->id,
            'amount' => (int) $p->amount,
            'method' => $p->method,
            'paid_at' => $p->paid_at?->toDateString(),
            'note' => $p->note,
            'supplier' => $p->supplier ? ['id' => $p->supplier->id, 'name' => $p->supplier->name] : null,
            'purchase_order' => $p->purchaseOrder ? ['id' => $p->purchaseOrder->id, 'reference' => $p->purchaseOrder->reference] : null,
            'created_by' => $p->creator?->name,
            'created_at' => $p->created_at?->toIso8601String(),
        ];
    }
}
