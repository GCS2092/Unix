<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Supplier extends Model
{
    protected $fillable = [
        'name',
        'reference_prefix',
        'contact_name',
        'email',
        'phone',
        'address',
        'city',
        'country',
        'notes',
        'is_active',
    ];

    protected function casts(): array
    {
        return ['is_active' => 'boolean'];
    }

    /** Produits fournis par ce fournisseur (pivot : reference, cout, delai, principal). */
    public function products(): BelongsToMany
    {
        return $this->belongsToMany(Product::class, 'product_supplier')
            ->withPivot(['supplier_sku', 'cost_price', 'lead_time_days', 'is_primary'])
            ->withTimestamps()
            ->orderBy('products.name');
    }

    public function stockMovements(): HasMany
    {
        return $this->hasMany(StockMovement::class);
    }

    public function purchaseOrders(): HasMany
    {
        return $this->hasMany(PurchaseOrder::class);
    }

    public function payments(): HasMany
    {
        return $this->hasMany(SupplierPayment::class);
    }

    /**
     * Prefixe de reference unique derive du nom (ex. « Samsung Benin » -> « SAMBEN »).
     * Suffixe numerique en cas de collision.
     */
    public static function generateReferencePrefix(string $name): string
    {
        $ascii = \Illuminate\Support\Str::ascii($name);
        $clean = strtoupper((string) preg_replace('/[^A-Za-z0-9]+/', '', $ascii));
        $base = substr($clean, 0, 10);
        if (strlen($base) < 2) {
            $base = 'FRN';
        }

        $prefix = $base;
        $i = 2;
        while (static::query()->where('reference_prefix', $prefix)->exists()) {
            $suffix = (string) $i++;
            $prefix = substr($base, 0, 12 - strlen($suffix)).$suffix;
        }

        return $prefix;
    }

    /** Vrai si le fournisseur a un historique qui justifie l'archivage plutot que la suppression. */
    public function hasHistory(): bool
    {
        return $this->stockMovements()->exists()
            || $this->purchaseOrders()->exists()
            || $this->payments()->exists();
    }
}
