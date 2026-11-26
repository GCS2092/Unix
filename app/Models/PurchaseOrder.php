<?php

namespace App\Models;

use App\Enums\PurchaseOrderStatus;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class PurchaseOrder extends Model
{
    protected $fillable = [
        'reference', 'supplier_id', 'status', 'order_date', 'expected_date',
        'notes', 'total_amount', 'created_by',
    ];

    protected function casts(): array
    {
        return [
            'status' => PurchaseOrderStatus::class,
            'order_date' => 'date:Y-m-d',
            'expected_date' => 'date:Y-m-d',
            'total_amount' => 'integer',
        ];
    }

    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function items(): HasMany
    {
        return $this->hasMany(PurchaseOrderItem::class);
    }

    public function receipts(): HasMany
    {
        return $this->hasMany(PurchaseReceipt::class);
    }

    public function payments(): HasMany
    {
        return $this->hasMany(SupplierPayment::class);
    }

    /** Commandable : encore des unites en attente de reception. */
    public function hasRemaining(): bool
    {
        return $this->items()->whereColumn('quantity_received', '<', 'quantity_ordered')->exists();
    }

    public function receivedAmount(): int
    {
        return (int) $this->items()
            ->selectRaw('COALESCE(SUM(quantity_received * COALESCE(unit_cost, 0)), 0) as t')
            ->value('t');
    }

    public function orderedAmount(): int
    {
        return (int) $this->items()
            ->selectRaw('COALESCE(SUM(quantity_ordered * COALESCE(unit_cost, 0)), 0) as t')
            ->value('t');
    }
}
