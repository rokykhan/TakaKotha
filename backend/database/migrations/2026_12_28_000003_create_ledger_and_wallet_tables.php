<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('wallets', function (Blueprint $table) {
            $table->id();
            $table->foreignId('account_id')->constrained()->cascadeOnDelete();
            $table->string('name', 100);
            $table->string('type', 20)->default('cash'); // cash, bank, mfs, card, other
            $table->string('currency', 10)->default('BDT');
            $table->decimal('opening_balance', 18, 4)->default(0);
            $table->decimal('current_balance', 18, 4)->default(0);
            $table->string('color', 20)->nullable();
            $table->boolean('is_archived')->default(false);
            $table->timestamps();
            $table->softDeletes();

            $table->index(['account_id', 'is_archived']);
        });

        Schema::create('wallet_transactions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('account_id')->constrained()->cascadeOnDelete();
            $table->foreignId('wallet_id')->constrained()->cascadeOnDelete();
            $table->string('direction', 10); // in, out
            $table->decimal('amount', 18, 4);
            $table->string('currency', 10)->default('BDT');
            $table->string('source_type', 40); // transaction, transfer, due_settlement, savings
            $table->unsignedBigInteger('source_id')->nullable();
            $table->uuid('transfer_group_id')->nullable()->index();
            $table->string('note', 255)->nullable();
            $table->timestamp('occurred_at')->index();
            $table->timestamps();

            $table->index(['account_id', 'wallet_id', 'occurred_at']);
        });

        Schema::create('categories', function (Blueprint $table) {
            $table->id();
            $table->foreignId('account_id')->constrained()->cascadeOnDelete();
            $table->string('name', 100);
            $table->string('name_bn', 120)->nullable();
            $table->string('type', 15); // income, expense
            $table->string('icon', 40)->nullable();
            $table->string('color', 20)->nullable();
            $table->boolean('is_default')->default(false);
            $table->timestamps();

            $table->index(['account_id', 'type']);
        });

        Schema::create('transactions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('account_id')->constrained()->cascadeOnDelete();
            $table->string('type', 15); // income, expense
            $table->decimal('amount', 18, 4);
            $table->string('currency', 10)->default('BDT');
            $table->decimal('exchange_rate', 18, 6)->default(1);
            $table->decimal('base_amount', 18, 4);
            $table->foreignId('category_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('wallet_id')->nullable()->constrained()->nullOnDelete();
            $table->string('description', 500)->nullable();
            $table->date('occurred_at')->index();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['account_id', 'type', 'occurred_at']);
        });

        Schema::create('idempotency_keys', function (Blueprint $table) {
            $table->id();
            $table->string('key', 120)->unique();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('endpoint', 160);
            $table->json('response_body')->nullable();
            $table->unsignedSmallInteger('status_code')->default(200);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('idempotency_keys');
        Schema::dropIfExists('transactions');
        Schema::dropIfExists('categories');
        Schema::dropIfExists('wallet_transactions');
        Schema::dropIfExists('wallets');
    }
};
