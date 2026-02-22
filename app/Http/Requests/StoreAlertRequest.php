<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreAlertRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'device_id' => 'nullable|exists:devices,id',
            'name' => 'required|string|max:255',
            'metric_type' => 'required|string',
            'identifier' => 'nullable|string|max:255',
            'operator' => 'required|in:gt,gte,lt,lte,eq',
            'threshold' => 'required|numeric',
            'severity' => 'required|in:info,warning,critical',
            'duration' => 'nullable|integer|min:0',
            'is_active' => 'boolean',
        ];
    }
}
