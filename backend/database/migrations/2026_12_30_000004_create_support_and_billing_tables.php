<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('support_messages', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('sender', 15); // user, qora
            $table->text('body');
            $table->timestamps();

            $table->index(['user_id', 'id']);
        });

        Schema::table('users', function (Blueprint $table) {
            $table->string('plan_slug', 30)->default('free')->after('star_balance');
            $table->timestamp('trial_ends_at')->nullable()->after('plan_slug');
            $table->timestamp('plan_expires_at')->nullable()->after('trial_ends_at');
        });

        Schema::create('subscription_orders', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('plan_slug', 30);
            $table->unsignedSmallInteger('duration_months')->nullable(); // null = lifetime
            $table->decimal('amount', 12, 2);
            $table->string('currency', 10)->default('BDT');
            $table->string('gateway', 20); // bkash, nagad, card, bank
            $table->string('status', 20)->default('pending'); // pending, paid, failed, cancelled
            $table->string('transaction_ref', 100)->nullable();
            $table->json('meta')->nullable();
            $table->timestamp('paid_at')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('subscription_orders');

        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['plan_slug', 'trial_ends_at', 'plan_expires_at']);
        });

        Schema::dropIfExists('support_messages');
    }
};
