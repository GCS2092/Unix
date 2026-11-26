<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('purchase_orders', function (Blueprint $t): void {
            $t->id();
            $t->string('reference', 30)->unique();
            $t->foreignId('supplier_id')->constrained('suppliers')->restrictOnDelete();
            $t->string('status', 30)->default('draft')->index(); // draft, sent, partially_received, received, cancelled
            $t->date('order_date');
            $t->date('expected_date')->nullable();
            $t->text('notes')->nullable();
            $t->unsignedBigInteger('total_amount')->default(0); // somme(qte * cout unitaire), cout inconnu = 0
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
        });

        Schema::create('purchase_order_items', function (Blueprint $t): void {
            $t->id();
            $t->foreignId('purchase_order_id')->constrained('purchase_orders')->cascadeOnDelete();
            $t->foreignId('product_id')->nullable()->constrained('products')->nullOnDelete();
            $t->string('product_name')->nullable(); // snapshot : le produit peut etre supprime plus tard
            $t->string('supplier_sku', 100)->nullable();
            $t->unsignedInteger('quantity_ordered');
            $t->unsignedInteger('quantity_received')->default(0);
            $t->unsignedBigInteger('unit_cost')->nullable(); // snapshot du prix d'achat au moment de la commande
            $t->timestamps();

            $t->index(['purchase_order_id', 'product_id']);
        });

        Schema::create('purchase_receipts', function (Blueprint $t): void {
            $t->id();
            $t->foreignId('purchase_order_id')->constrained('purchase_orders')->cascadeOnDelete();
            $t->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $t->string('note', 500)->nullable();
            $t->timestamps();
        });

        Schema::create('purchase_receipt_items', function (Blueprint $t): void {
            $t->id();
            $t->foreignId('purchase_receipt_id')->constrained('purchase_receipts')->cascadeOnDelete();
            $t->foreignId('purchase_order_item_id')->constrained('purchase_order_items')->cascadeOnDelete();
            $t->foreignId('product_id')->nullable()->constrained('products')->nullOnDelete();
            $t->string('product_name')->nullable();
            $t->unsignedInteger('quantity');
            $t->unsignedBigInteger('unit_cost')->nullable();
            $t->timestamps();
        });

        Schema::create('supplier_payments', function (Blueprint $t): void {
            $t->id();
            $t->foreignId('supplier_id')->constrained('suppliers')->restrictOnDelete();
            $t->foreignId('purchase_order_id')->nullable()->constrained('purchase_orders')->nullOnDelete();
            $t->unsignedBigInteger('amount');
            $t->string('method', 50)->nullable(); // especes, virement, mobile money...
            $t->date('paid_at');
            $t->string('note', 500)->nullable();
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
        });

        Schema::table('stock_movements', function (Blueprint $t): void {
            $t->foreignId('purchase_receipt_id')->nullable()->after('supplier_id')
                ->constrained('purchase_receipts')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('stock_movements', function (Blueprint $t): void {
            $t->dropConstrainedForeignId('purchase_receipt_id');
        });
        Schema::dropIfExists('supplier_payments');
        Schema::dropIfExists('purchase_receipt_items');
        Schema::dropIfExists('purchase_receipts');
        Schema::dropIfExists('purchase_order_items');
        Schema::dropIfExists('purchase_orders');
    }
};
