<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('suppliers', function (Blueprint $t): void {
            // Prefixe des references de bons de commande : BC-<PREFIX>-0001.
            // Unique pour garantir la coherence et le regroupement par fournisseur.
            $t->string('reference_prefix', 12)->nullable()->unique()->after('name');
        });
    }

    public function down(): void
    {
        Schema::table('suppliers', function (Blueprint $t): void {
            $t->dropUnique(['reference_prefix']);
            $t->dropColumn('reference_prefix');
        });
    }
};
