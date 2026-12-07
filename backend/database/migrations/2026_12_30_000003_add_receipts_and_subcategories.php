<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            $table->string('receipt_path', 255)->nullable()->after('description');
        });

        Schema::table('categories', function (Blueprint $table) {
            $table->foreignId('parent_id')
                ->nullable()
                ->after('account_id')
                ->constrained('categories')
                ->nullOnDelete();
            $table->index(['account_id', 'parent_id']);
        });
    }

    public function down(): void
    {
        Schema::table('categories', function (Blueprint $table) {
            $table->dropIndex(['account_id', 'parent_id']);
            $table->dropConstrainedForeignId('parent_id');
        });

        Schema::table('transactions', function (Blueprint $table) {
            $table->dropColumn('receipt_path');
        });
    }
};
