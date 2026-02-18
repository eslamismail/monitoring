<script setup>
import { ref, reactive, computed } from "vue";
import { Head, useForm, router } from "@inertiajs/vue3";
import AppLayout from "@/Layouts/AppLayout.vue";

const props = defineProps({
    device: Object,
    groups: Array,
});

const form = useForm({
    name: props.device.name || "",
    hostname: props.device.hostname || "",
    ip_address: props.device.ip_address || "",
    gpu_oid: props.device.gpu_oid || "",
    snmp_version: props.device.snmp_version?.toString() || "2",
    snmp_community: props.device.snmp_community || "public",
    snmp_username: props.device.snmp_username || "",
    snmp_auth_protocol: props.device.snmp_auth_protocol || "SHA",
    snmp_auth_password: props.device.snmp_auth_password || "",
    snmp_priv_protocol: props.device.snmp_priv_protocol || "AES",
    snmp_priv_password: props.device.snmp_priv_password || "",
    snmp_security_level: props.device.snmp_security_level || "authPriv",
    snmp_port: props.device.snmp_port || 161,
    polling_interval: props.device.polling_interval || 60,
    device_group_id: props.device.device_group_id || null,
    notes: props.device.notes || "",
});

// Connection test state
const testState = reactive({
    loading: false,
    success: null,
    message: "",
    sysInfo: null,
});

const testConnection = async () => {
    testState.loading = true;
    testState.success = null;
    testState.message = "";
    testState.sysInfo = null;

    try {
        const response = await axios.post(route("devices.test-connection"), {
            ip_address: form.ip_address,
            snmp_version: form.snmp_version,
            snmp_community: form.snmp_community,
            snmp_username: form.snmp_username,
            snmp_auth_protocol: form.snmp_auth_protocol,
            snmp_auth_password: form.snmp_auth_password,
            snmp_priv_protocol: form.snmp_priv_protocol,
            snmp_priv_password: form.snmp_priv_password,
            snmp_security_level: form.snmp_security_level,
            snmp_port: form.snmp_port,
        });

        const data = response.data;
        testState.success = data.success;
        testState.message = data.message;
        testState.sysInfo = data.system_info || null;
    } catch (error) {
        testState.success = false;
        testState.message =
            "Connection test failed: " +
            (error.response?.data?.message || error.message);
    } finally {
        testState.loading = false;
    }
};

const submit = () => {
    form.put(route("devices.update", props.device.id));
};

const deleteDevice = () => {
    if (
        confirm(
            "Are you sure you want to delete this device? This action cannot be undone.",
        )
    ) {
        router.delete(route("devices.destroy", props.device.id));
    }
};
</script>

<template>
    <Head :title="`Edit ${device.name}`" />

    <AppLayout>
        <!-- Page Header -->
        <div class="d-flex align-center mb-6">
            <v-btn
                icon
                variant="text"
                @click="router.visit(route('devices.show', device.id))"
                class="mr-3"
            >
                <v-icon>mdi-arrow-left</v-icon>
            </v-btn>
            <div class="flex-grow-1">
                <h1 class="text-h4 font-weight-bold mb-1">Edit Device</h1>
                <p class="text-body-2 text-medium-emphasis mb-0">
                    Update configuration for {{ device.name }}
                </p>
            </div>
            <v-btn
                color="error"
                variant="tonal"
                prepend-icon="mdi-delete"
                @click="deleteDevice"
            >
                Delete
            </v-btn>
        </div>

        <v-row justify="center">
            <v-col cols="12" lg="8">
                <v-card>
                    <v-card-text class="pa-6">
                        <!-- Basic Information -->
                        <h3 class="text-h6 font-weight-bold mb-4">
                            <v-icon start color="primary">mdi-server</v-icon>
                            Device Information
                        </h3>

                        <v-row>
                            <v-col cols="12" md="6">
                                <v-text-field
                                    v-model="form.name"
                                    label="Device Name"
                                    placeholder="e.g., Core Router"
                                    prepend-inner-icon="mdi-label-outline"
                                    :error-messages="form.errors.name"
                                />
                            </v-col>
                            <v-col cols="12" md="6">
                                <v-text-field
                                    v-model="form.hostname"
                                    label="Hostname (Optional)"
                                    placeholder="e.g., router-01.local"
                                    prepend-inner-icon="mdi-dns-outline"
                                    :error-messages="form.errors.hostname"
                                />
                            </v-col>
                            <v-col cols="12" md="6">
                                <v-text-field
                                    v-model="form.gpu_oid"
                                    label="GPU OID (Optional)"
                                    placeholder="e.g., .1.3.6.1.4.1..."
                                    prepend-inner-icon="mdi-expansion-card"
                                    :error-messages="form.errors.gpu_oid"
                                    hint="OID for GPU usage percentage"
                                    persistent-hint
                                />
                            </v-col>
                            <v-col cols="12" md="6">
                                <v-text-field
                                    v-model="form.ip_address"
                                    label="IP Address"
                                    placeholder="e.g., 192.168.1.1"
                                    prepend-inner-icon="mdi-ip-network"
                                    :error-messages="form.errors.ip_address"
                                />
                            </v-col>
                            <v-col cols="12" md="6">
                                <v-select
                                    v-model="form.device_group_id"
                                    label="Device Group (Optional)"
                                    :items="groups"
                                    item-title="name"
                                    item-value="id"
                                    prepend-inner-icon="mdi-folder-outline"
                                    clearable
                                    :error-messages="
                                        form.errors.device_group_id
                                    "
                                />
                            </v-col>
                        </v-row>

                        <v-divider class="my-6" />

                        <!-- SNMP Configuration -->
                        <h3 class="text-h6 font-weight-bold mb-4">
                            <v-icon start color="primary"
                                >mdi-network-outline</v-icon
                            >
                            SNMP Configuration
                        </h3>

                        <v-row>
                            <v-col cols="12" md="6">
                                <v-select
                                    v-model="form.snmp_version"
                                    label="SNMP Version"
                                    :items="[
                                        { title: 'SNMP v1', value: '1' },
                                        { title: 'SNMP v2c', value: '2' },
                                        { title: 'SNMP v3', value: '3' },
                                    ]"
                                    item-title="title"
                                    item-value="value"
                                    prepend-inner-icon="mdi-tag-outline"
                                    :error-messages="form.errors.snmp_version"
                                />
                            </v-col>
                            <v-col cols="12" md="6">
                                <v-text-field
                                    v-model.number="form.snmp_port"
                                    label="SNMP Port"
                                    type="number"
                                    prepend-inner-icon="mdi-pound"
                                    :error-messages="form.errors.snmp_port"
                                />
                            </v-col>
                        </v-row>

                        <!-- v1/v2c Settings -->
                        <v-row v-if="form.snmp_version !== '3'">
                            <v-col cols="12">
                                <v-text-field
                                    v-model="form.snmp_community"
                                    label="Community String"
                                    prepend-inner-icon="mdi-key-outline"
                                    :error-messages="form.errors.snmp_community"
                                />
                            </v-col>
                        </v-row>

                        <!-- v3 Settings -->
                        <template v-else>
                            <v-row>
                                <v-col cols="12" md="6">
                                    <v-text-field
                                        v-model="form.snmp_username"
                                        label="Username"
                                        prepend-inner-icon="mdi-account-outline"
                                        :error-messages="
                                            form.errors.snmp_username
                                        "
                                    />
                                </v-col>
                                <v-col cols="12" md="6">
                                    <v-select
                                        v-model="form.snmp_security_level"
                                        label="Security Level"
                                        :items="[
                                            {
                                                title: 'No Auth, No Privacy',
                                                value: 'noAuthNoPriv',
                                            },
                                            {
                                                title: 'Auth, No Privacy',
                                                value: 'authNoPriv',
                                            },
                                            {
                                                title: 'Auth + Privacy',
                                                value: 'authPriv',
                                            },
                                        ]"
                                        item-title="title"
                                        item-value="value"
                                        prepend-inner-icon="mdi-shield-outline"
                                    />
                                </v-col>
                            </v-row>
                            <v-row
                                v-if="
                                    form.snmp_security_level !== 'noAuthNoPriv'
                                "
                            >
                                <v-col cols="12" md="6">
                                    <v-select
                                        v-model="form.snmp_auth_protocol"
                                        label="Auth Protocol"
                                        :items="['MD5', 'SHA']"
                                        prepend-inner-icon="mdi-lock-outline"
                                    />
                                </v-col>
                                <v-col cols="12" md="6">
                                    <v-text-field
                                        v-model="form.snmp_auth_password"
                                        label="Auth Password"
                                        type="password"
                                        prepend-inner-icon="mdi-lock"
                                    />
                                </v-col>
                            </v-row>
                            <v-row
                                v-if="form.snmp_security_level === 'authPriv'"
                            >
                                <v-col cols="12" md="6">
                                    <v-select
                                        v-model="form.snmp_priv_protocol"
                                        label="Privacy Protocol"
                                        :items="['DES', 'AES']"
                                        prepend-inner-icon="mdi-shield-lock"
                                    />
                                </v-col>
                                <v-col cols="12" md="6">
                                    <v-text-field
                                        v-model="form.snmp_priv_password"
                                        label="Privacy Password"
                                        type="password"
                                        prepend-inner-icon="mdi-shield-key"
                                    />
                                </v-col>
                            </v-row>
                        </template>

                        <!-- Test Connection -->
                        <v-row class="mt-4">
                            <v-col cols="12">
                                <v-btn
                                    variant="tonal"
                                    :loading="testState.loading"
                                    @click="testConnection"
                                >
                                    <v-icon start>mdi-lan-connect</v-icon>
                                    Test Connection
                                </v-btn>

                                <v-alert
                                    v-if="testState.success !== null"
                                    :type="
                                        testState.success ? 'success' : 'error'
                                    "
                                    variant="tonal"
                                    class="mt-4"
                                >
                                    {{ testState.message }}
                                    <template v-if="testState.sysInfo">
                                        <div class="mt-2 text-caption">
                                            <strong>System:</strong>
                                            {{ testState.sysInfo.sysDescr }}
                                        </div>
                                    </template>
                                </v-alert>
                            </v-col>
                        </v-row>

                        <v-divider class="my-6" />

                        <!-- Polling Settings -->
                        <h3 class="text-h6 font-weight-bold mb-4">
                            <v-icon start color="primary"
                                >mdi-timer-outline</v-icon
                            >
                            Polling Settings
                        </h3>

                        <v-row>
                            <v-col cols="12" md="6">
                                <v-select
                                    v-model="form.polling_interval"
                                    label="Polling Interval"
                                    :items="[
                                        { title: '30 seconds', value: 30 },
                                        { title: '1 minute', value: 60 },
                                        { title: '2 minutes', value: 120 },
                                        { title: '5 minutes', value: 300 },
                                        { title: '10 minutes', value: 600 },
                                    ]"
                                    item-title="title"
                                    item-value="value"
                                    prepend-inner-icon="mdi-refresh"
                                    :error-messages="
                                        form.errors.polling_interval
                                    "
                                />
                            </v-col>
                        </v-row>

                        <v-divider class="my-6" />

                        <!-- Notes -->
                        <h3 class="text-h6 font-weight-bold mb-4">
                            <v-icon start color="primary"
                                >mdi-note-text-outline</v-icon
                            >
                            Notes
                        </h3>

                        <v-textarea
                            v-model="form.notes"
                            label="Notes (Optional)"
                            placeholder="Add any notes about this device..."
                            rows="3"
                            :error-messages="form.errors.notes"
                        />
                    </v-card-text>

                    <v-divider />

                    <v-card-actions class="pa-5">
                        <v-btn
                            variant="text"
                            @click="
                                router.visit(route('devices.show', device.id))
                            "
                        >
                            Cancel
                        </v-btn>
                        <v-spacer />
                        <v-btn
                            color="primary"
                            size="large"
                            :loading="form.processing"
                            @click="submit"
                        >
                            <v-icon start>mdi-check</v-icon>
                            Save Changes
                        </v-btn>
                    </v-card-actions>
                </v-card>
            </v-col>
        </v-row>
    </AppLayout>
</template>
