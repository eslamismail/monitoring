<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreDeviceRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'name' => 'required|string|max:255',
            'hostname' => 'nullable|string|max:255',
            'ip_address' => 'required|ip',
            'snmp_version' => 'required|in:1,2,3',
            'snmp_community' => 'required_unless:snmp_version,3|nullable|string|max:255',
            'snmp_username' => 'required_if:snmp_version,3|nullable|string|max:255',
            'snmp_auth_protocol' => 'nullable|in:MD5,SHA',
            'snmp_auth_password' => 'nullable|string|max:255',
            'snmp_priv_protocol' => 'nullable|in:DES,AES',
            'snmp_priv_password' => 'nullable|string|max:255',
            'snmp_security_level' => 'nullable|in:noAuthNoPriv,authNoPriv,authPriv',
            'snmp_port' => 'nullable|integer|min:1|max:65535',
            'polling_interval' => 'nullable|integer|min:10|max:3600',
            'gpu_oid' => 'nullable|string|max:255',
            'device_group_id' => 'nullable|exists:device_groups,id',
            'tags' => 'nullable|array',
            'notes' => 'nullable|string',
        ];
    }
}
