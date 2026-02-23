<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('metrics', function (Blueprint $table) {
            $table->id();
            $table->foreignId('device_id')->constrained()->onDelete('cascade');
            $table->string('metric_type'); // cpu, memory, disk, network_in, network_out, uptime, custom
            $table->string('oid')->nullable();
            $table->string('identifier')->nullable(); // e.g., interface name, disk mount point
            $table->decimal('value', 20, 4);
            $table->string('unit')->nullable(); // %, bytes, bps, seconds, etc.
            $table->json('metadata')->nullable();
            $table->timestamp('collected_at');

            $table->index(['device_id', 'metric_type', 'collected_at']);
            $table->index(['collected_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('metrics');
    }
};
