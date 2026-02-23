<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('alerts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('device_id')->constrained()->onDelete('cascade');
            $table->string('name');
            $table->string('metric_type'); // cpu, memory, disk, custom
            $table->string('identifier')->nullable(); // specific disk, interface, etc.
            $table->string('operator'); // gt, lt, eq, gte, lte
            $table->decimal('threshold', 20, 4);
            $table->string('severity')->default('warning'); // info, warning, critical
            $table->unsignedInteger('duration')->default(0); // seconds to wait before triggering
            $table->boolean('is_active')->default(true);
            $table->timestamps();

            $table->index(['device_id', 'is_active']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('alerts');
    }
};
