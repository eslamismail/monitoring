<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('devices', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('hostname')->nullable();
            $table->string('ip_address');
            $table->unsignedTinyInteger('snmp_version')->default(2); // 1, 2, 3

            // SNMP v1/v2c credentials
            $table->string('snmp_community')->nullable();

            // SNMP v3 credentials
            $table->string('snmp_username')->nullable();
            $table->string('snmp_auth_protocol')->nullable(); // MD5, SHA
            $table->text('snmp_auth_password')->nullable();
            $table->string('snmp_priv_protocol')->nullable(); // DES, AES
            $table->text('snmp_priv_password')->nullable();
            $table->string('snmp_security_level')->nullable(); // noAuthNoPriv, authNoPriv, authPriv

            $table->unsignedInteger('snmp_port')->default(161);
            $table->unsignedInteger('snmp_timeout')->default(1000000); // microseconds
            $table->unsignedInteger('snmp_retries')->default(3);

            $table->unsignedInteger('polling_interval')->default(60); // seconds
            $table->string('status')->default('unknown'); // online, offline, warning, critical, unknown
            $table->json('tags')->nullable();
            $table->text('notes')->nullable();

            $table->string('sys_name')->nullable();
            $table->string('sys_descr')->nullable();
            $table->string('sys_location')->nullable();
            $table->string('sys_contact')->nullable();

            $table->timestamp('last_polled_at')->nullable();
            $table->timestamp('last_successful_poll_at')->nullable();

            $table->foreignId('user_id')->constrained()->onDelete('cascade');
            $table->foreignId('device_group_id')->nullable()->constrained()->nullOnDelete();

            $table->timestamps();

            $table->index(['status']);
            $table->index(['ip_address']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('devices');
    }
};
