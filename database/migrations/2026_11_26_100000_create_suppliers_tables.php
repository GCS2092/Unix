<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('suppliers', function (Blueprint $t): void {
            $t->id();
            $t->string('name');
            $t->string('contact_name')->nullable();
            $t->string('email')->nullable();
            $t->string('phone')->nullable();
            $t->string('address')->nullable();
            $t->string('city')->nullable();
            $t->string('country')->nullable();
            $t->text('notes')->nullable();
            $t->boolean('is_active')->default(true)->index();
            $t->timestamps();
        });

        Schema::create('product_supplier', function (Blueprint $t): void {
            $t->id();
            $t->foreignId('product_id')->constrained('products')->cascadeOnDelete();
            $t->foreignId('supplier_id')->constrained('suppliers')->cascadeOnDelete();
            $t->string('supplier_sku', 100)->nullable();   // reference chez le fournisseur
            $t->unsignedBigInteger('cost_price')->nullable(); // cout d'achat unitaire, null = non renseigne
            $t->unsignedSmallInteger('lead_time_days')->nullable(); // delai de livraison en jours
            $t->boolean('is_primary')->default(false);      // fournisseur habituel du produit
            $t->timestamps();

            $t->unique(['product_id', 'supplier_id']);
            $t->index('supplier_id');
        });

        Schema::table('stock_movements', function (Blueprint $t): void {
            $t->foreignId('supplier_id')->nullable()->after('order_id')
                ->constrained('suppliers')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('stock_movements', function (Blueprint $t): void {
            $t->dropConstrainedForeignId('supplier_id');
        });
        Schema::dropIfExists('product_supplier');
        Schema::dropIfExists('suppliers');
    }
};
