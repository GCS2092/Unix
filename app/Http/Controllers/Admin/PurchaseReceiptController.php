<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\PurchaseOrder;
use App\Services\ActivityLogger;
use App\Services\PurchasingService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PurchaseReceiptController extends Controller
{
    public function store(Request $request, PurchaseOrder $purchaseOrder, PurchasingService $purchasing, ActivityLogger $activity): JsonResponse
    {
        $data = $request->validate([
            'note' => ['nullable', 'string', 'max:500'],
            'items' => ['required', 'array', 'min:1', 'max:200'],
            'items.*.item_id' => ['required', 'integer', 'distinct'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:100000'],
        ]);

        $receipt = $purchasing->receive($purchaseOrder, $data['items'], $request->user(), $data['note'] ?? null);

        $activity->log($request->user(), 'purchase_order.received', $purchaseOrder, [
            'reference' => $purchaseOrder->reference,
            'receipt_id' => $receipt->id,
            'lines' => count($data['items']),
        ]);

        return response()->json([
            'data' => [
                'receipt_id' => $receipt->id,
                'status' => $purchaseOrder->fresh()->status->value,
            ],
        ], 201);
    }
}
