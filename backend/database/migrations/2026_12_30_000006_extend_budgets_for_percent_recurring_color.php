<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('budgets', function (Blueprint $table) {
            $table->string('limit_mode', 15)->default('fixed')->after('year_month'); // fixed, percent
            $table->decimal('percent_of_income', 6, 2)->nullable()->after('limit_mode');
            $table->boolean('is_recurring')->default(false)->after('alert_threshold_pct');
            $table->string('color', 20)->nullable()->after('is_recurring');
        });
    }

    public function down(): void
    {
        Schema::table('budgets', function (Blueprint $table) {
            $table->dropColumn(['limit_mode', 'percent_of_income', 'is_recurring', 'color']);
        });
    }
};
