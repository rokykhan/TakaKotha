<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('due_share_links', function (Blueprint $table) {
            $table->id();
            $table->foreignId('account_id')->constrained()->cascadeOnDelete();
            $table->foreignId('person_id')->constrained()->cascadeOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('token_hash', 64)->unique();
            $table->timestamp('expires_at');
            $table->timestamp('revoked_at')->nullable();
            $table->string('response', 15)->nullable(); // confirmed, disputed
            $table->string('response_note', 500)->nullable();
            $table->string('response_fingerprint', 64)->nullable();
            $table->timestamp('responded_at')->nullable();
            $table->timestamps();
        });

        Schema::create('samities', function (Blueprint $table) {
            $table->id();
            $table->foreignId('account_id')->constrained()->cascadeOnDelete();
            $table->string('name', 120);
            $table->decimal('monthly_amount', 18, 4);
            $table->string('start_month', 7);
            $table->timestamps();
        });

        Schema::create('samity_members', function (Blueprint $table) {
            $table->id();
            $table->foreignId('samity_id')->constrained()->cascadeOnDelete();
            $table->string('name', 120);
            $table->string('phone', 30)->nullable();
            $table->unsignedSmallInteger('turn_order');
            $table->timestamps();
        });

        Schema::create('samity_payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('samity_member_id')->constrained()->cascadeOnDelete();
            $table->string('year_month', 7);
            $table->timestamps();
            $table->unique(['samity_member_id', 'year_month']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('samity_payments');
        Schema::dropIfExists('samity_members');
        Schema::dropIfExists('samities');
        Schema::dropIfExists('due_share_links');
    }
};
