<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('price_records', function (Blueprint $table) {
            $table->id();
            $table->foreignId('account_id')->constrained()->cascadeOnDelete();
            $table->string('item', 80);
            $table->string('unit', 20);
            $table->decimal('quantity', 12, 3);
            $table->decimal('total', 18, 4);
            $table->date('bought_at');
            $table->timestamps();

            $table->index(['account_id', 'item', 'unit']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('price_records');
    }
};
