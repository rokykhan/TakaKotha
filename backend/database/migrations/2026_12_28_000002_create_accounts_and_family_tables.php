<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('accounts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('owner_id')->constrained('users')->cascadeOnDelete();
            $table->string('name', 120);
            $table->string('kind', 20)->default('personal'); // personal, business, family
            $table->string('base_currency', 10)->default('BDT');
            $table->boolean('is_archived')->default(false);
            $table->timestamps();
            $table->softDeletes();
        });

        Schema::create('account_members', function (Blueprint $table) {
            $table->id();
            $table->foreignId('account_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('role', 20)->default('viewer'); // owner, admin, editor, viewer
            $table->timestamps();

            $table->unique(['account_id', 'user_id']);
        });

        Schema::create('account_settings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('account_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('custom_currency_symbol', 10)->default('৳');
            $table->boolean('auto_category_enabled')->default(true);
            $table->boolean('multi_currency_enabled')->default(false);
            $table->string('carryover_mode', 25)->default('net_balance'); // none, net_balance, wallet_balances
            $table->boolean('sms_enabled')->default(true);
            $table->text('sms_template')->nullable();
            $table->timestamps();
        });

        Schema::create('family_invitations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('account_id')->constrained()->cascadeOnDelete();
            $table->foreignId('invited_by')->constrained('users')->cascadeOnDelete();
            $table->string('email');
            $table->string('role', 20)->default('viewer');
            $table->string('token', 64)->unique();
            $table->string('status', 20)->default('pending'); // pending, accepted, revoked
            $table->timestamp('expires_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('family_invitations');
        Schema::dropIfExists('account_settings');
        Schema::dropIfExists('account_members');
        Schema::dropIfExists('accounts');
    }
};
