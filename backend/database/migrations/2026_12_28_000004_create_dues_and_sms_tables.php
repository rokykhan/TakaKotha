<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('people', function (Blueprint $table) {
            $table->id();
            $table->foreignId('account_id')->constrained()->cascadeOnDelete();
            $table->string('name', 120);
            $table->string('phone', 30)->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['account_id', 'name']);
        });

        Schema::create('due_records', function (Blueprint $table) {
            $table->id();
            $table->foreignId('account_id')->constrained()->cascadeOnDelete();
            $table->foreignId('person_id')->constrained()->cascadeOnDelete();
            $table->string('direction', 15); // receivable (পাবো), payable (দিবো)
            $table->decimal('amount', 18, 4);
            $table->decimal('settled_amount', 18, 4)->default(0);
            $table->string('currency', 10)->default('BDT');
            $table->string('status', 15)->default('open'); // open, partial, settled
            $table->date('due_date')->nullable();
            $table->text('note')->nullable();
            $table->date('occurred_at');
            $table->timestamps();
            $table->softDeletes();

            $table->index(['account_id', 'direction', 'status']);
        });

        Schema::create('due_settlements', function (Blueprint $table) {
            $table->id();
            $table->foreignId('due_record_id')->constrained()->cascadeOnDelete();
            $table->foreignId('wallet_id')->nullable()->constrained()->nullOnDelete();
            $table->decimal('amount', 18, 4);
            $table->timestamp('settled_at');
            $table->timestamps();
        });

        Schema::create('sms_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('account_id')->constrained()->cascadeOnDelete();
            $table->foreignId('person_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('due_record_id')->nullable()->constrained()->nullOnDelete();
            $table->string('provider', 40)->default('log');
            $table->string('to_phone', 30);
            $table->text('body');
            $table->string('status', 20)->default('queued'); // queued, logged, sent, failed
            $table->unsignedSmallInteger('stars_cost')->default(0);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sms_logs');
        Schema::dropIfExists('due_settlements');
        Schema::dropIfExists('due_records');
        Schema::dropIfExists('people');
    }
};
