<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('recurring_transactions', function (Blueprint $table) {
            $table->string('run_time', 5)->nullable()->after('frequency'); // HH:MM (24h)
            $table->unsignedTinyInteger('day_of_week')->nullable()->after('run_time'); // 0=Sun..6=Sat
            $table->unsignedTinyInteger('day_of_month')->nullable()->after('day_of_week'); // 1..31
        });
    }

    public function down(): void
    {
        Schema::table('recurring_transactions', function (Blueprint $table) {
            $table->dropColumn(['run_time', 'day_of_week', 'day_of_month']);
        });
    }
};
