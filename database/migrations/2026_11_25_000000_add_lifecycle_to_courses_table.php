<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('courses', function (Blueprint $table) {
            if (! Schema::hasColumn('courses', 'ends_at')) {
                $table->timestamp('ends_at')->nullable()->after('is_published');
            }
            if (! Schema::hasColumn('courses', 'end_override')) {
                $table->string('end_override', 10)->nullable()->after('ends_at'); // ended | open
            }
            if (! Schema::hasColumn('courses', 'post_end_access')) {
                $table->string('post_end_access', 10)->default('full')->after('end_override'); // full | theory | practice | none
            }
        });
    }

    public function down(): void
    {
        Schema::table('courses', function (Blueprint $table) {
            foreach (['ends_at', 'end_override', 'post_end_access'] as $col) {
                if (Schema::hasColumn('courses', $col)) {
                    $table->dropColumn($col);
                }
            }
        });
    }
};
