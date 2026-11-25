<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Invoice extends Model
{
    protected $fillable = [
        'order_id', 'enrollment_id', 'space', 'number', 'status', 'issued_at', 'cancelled_at',
        'customer_name', 'customer_email', 'customer_phone', 'customer_address',
        'currency', 'subtotal', 'delivery_fee', 'total', 'locale', 'items', 'seller',
    ];

    protected function casts(): array
    {
        return [
            'issued_at' => 'datetime',
            'cancelled_at' => 'datetime',
            'items' => 'array',
            'seller' => 'array',
        ];
    }

    /** Une facture emise est figee : seuls le statut et la date d'annulation changent (puis un avoir est emis). */
    protected static function booted(): void
    {
        static::updating(function (self $invoice): void {
            $changed = array_diff(array_keys($invoice->getDirty()), ['status', 'cancelled_at', 'updated_at']);
            if ($changed !== []) {
                throw new \LogicException('Une facture emise ne peut pas etre modifiee : emettez un avoir.');
            }
        });
        static::deleting(function (): void {
            throw new \LogicException('Une facture emise ne peut pas etre supprimee.');
        });
    }
    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    public function enrollment(): BelongsTo
    {
        return $this->belongsTo(Enrollment::class);
    }
}