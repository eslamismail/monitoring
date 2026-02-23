<script setup>
import { ref, reactive, computed } from "vue";
import { Head, useForm, router } from "@inertiajs/vue3";
import AppLayout from "@/Layouts/AppLayout.vue";

const props = defineProps({
    groups: Array,
});

const step = ref(1);
const testResult = ref(null);
const testing = ref(false);

const form = useForm({
    name: "",
    hostname: "",
    ip_address: "",
    gpu_oid: "",
    snmp_version: 2,
    snmp_community: "public",
    snmp_username: "",
    snmp_auth_protocol: "SHA",
    snmp_auth_password: "",
    snmp_priv_protocol: "AES",
    snmp_priv_password: "",
    snmp_security_level: "authPriv",
    snmp_port: 161,
    polling_interval: 60,
    device_group_id: null,
    notes: "",
});

const snmpVersions = [
    { title: "SNMP v1", value: 1, subtitle: "Legacy, no encryption" },
    { title: "SNMP v2c", value: 2, subtitle: "Community string auth" },
    { title: "SNMP v3", value: 3, subtitle: "Full encryption support" },
];

const securityLevels = [
    {
        title: "No Auth, No Privacy",
        value: "noAuthNoPriv",
        icon: "mdi-lock-open-outline",
    },
    {
        title: "Auth, No Privacy",
        value: "authNoPriv",
        icon: "mdi-lock-outline",
    },
    { title: "Auth with Privacy", value: "authPriv", icon: "mdi-lock-check" },
];

const pollingIntervals = [
    { title: "30 seconds", value: 30, icon: "mdi-speedometer" },
    { title: "1 minute", value: 60, icon: "mdi-timer-outline" },
    { title: "2 minutes", value: 120, icon: "mdi-timer-outline" },
    { title: "5 minutes", value: 300, icon: "mdi-timer-sand" },
    { title: "10 minutes", value: 600, icon: "mdi-timer-sand-complete" },
];

const steps = [
    {
        title: "Basic Info",
        icon: "mdi-server-outline",
        subtitle: "Device details",
    },
    {
        title: "SNMP Config",
        icon: "mdi-network-outline",
        subtitle: "Protocol settings",
    },
    { title: "Test", icon: "mdi-connection", subtitle: "Verify connection" },
    {
        title: "Finish",
        icon: "mdi-check-circle-outline",
        subtitle: "Review & save",
    },
];

const isV3 = computed(() => form.snmp_version === 3);

const canProceedStep1 = computed(() => {
    return form.name?.trim() && form.ip_address?.trim();
});

const canProceedStep2 = computed(() => {
    if (form.snmp_version === 3) {
        return form.snmp_username?.trim();
    }
    return form.snmp_community?.trim();
});

const testConnection = async () => {
    testing.value = true;
    testResult.value = null;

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
        testResult.value = response.data;
    } catch (error) {
        testResult.value = {
            success: false,
            message:
                "Connection test failed: " +
                (error.response?.data?.message || error.message),
        };
    } finally {
        testing.value = false;
    }
};

const submit = () => {
    form.post(route("devices.store"));
};
</script>

<template>
    <Head title="Add Device" />

    <AppLayout>
        <!-- Page Header -->
        <div class="d-flex align-center mb-6">
            <v-btn
                icon
                variant="text"
                @click="router.visit(route('devices.index'))"
                class="mr-3"
            >
                <v-icon>mdi-arrow-left</v-icon>
            </v-btn>
            <div>
                <h1 class="text-h4 font-weight-bold mb-1">Add New Device</h1>
                <p class="text-body-2 text-medium-emphasis mb-0">
                    Configure SNMP monitoring for a network device
                </p>
            </div>
        </div>

        <v-row justify="center">
            <v-col cols="12" lg="10" xl="8">
                <!-- Progress Steps -->
                <v-card class="mb-6">
                    <v-card-text class="pa-0">
                        <div class="d-flex">
                            <div
                                v-for="(s, index) in steps"
                                :key="index"
                                class="flex-grow-1 text-center pa-4 position-relative"
                                :class="{
                                    'bg-primary': step > index + 1,
                                    'bg-primary-darken-1': step === index + 1,
                                }"
                                style="cursor: pointer"
                                @click="index + 1 < step && (step = index + 1)"
                            >
                                <v-avatar
                                    :color="
                                        step >= index + 1
                                            ? 'white'
                                            : 'grey-lighten-1'
                                    "
                                    :class="
                                        step >= index + 1 ? 'text-primary' : ''
                                    "
                                    size="40"
                                >
                                    <v-icon v-if="step > index + 1"
                                        >mdi-check</v-icon
                                    >
                                    <v-icon v-else>{{ s.icon }}</v-icon>
                                </v-avatar>
                                <div
                                    class="text-body-2 font-weight-medium mt-2"
                                    :class="
                                        step >= index + 1
                                            ? 'text-white'
                                            : 'text-medium-emphasis'
                                    "
                                >
                                    {{ s.title }}
                                </div>
                                <div
                                    class="text-caption d-none d-sm-block"
                                    :class="
                                        step >= index + 1
                                            ? 'text-primary-lighten-4'
                                            : 'text-disabled'
                                    "
                                >
                                    {{ s.subtitle }}
                                </div>
                            </div>
                        </div>
                    </v-card-text>
                </v-card>

                <!-- Step Content -->
                <v-card>
                    <v-window v-model="step">
                        <!-- Step 1: Basic Info -->
                        <v-window-item :value="1">
                            <v-card-text class="pa-6">
                                <div class="text-center mb-6">
                                    <v-avatar
                                        color="primary"
                                        size="64"
                                        variant="tonal"
                                        class="mb-3"
                                    >
                                        <v-icon size="32">mdi-server</v-icon>
                                    </v-avatar>
                                    <h2 class="text-h5 font-weight-bold">
                                        Device Information
                                    </h2>
                                    <p class="text-body-2 text-medium-emphasis">
                                        Enter the basic details for your device
                                    </p>
                                </div>

                                <v-row justify="center">
                                    <v-col cols="12" md="8">
                                        <v-text-field
                                            v-model="form.name"
                                            label="Device Name"
                                            placeholder="e.g., Production Server 01"
                                            prepend-inner-icon="mdi-label-outline"
                                            :error-messages="form.errors.name"
                                            class="mb-4"
                                        />

                                        <v-row>
                                            <v-col cols="12" sm="8">
                                                <v-text-field
                                                    v-model="form.ip_address"
                                                    label="IP Address"
                                                    placeholder="e.g., 192.168.1.100"
                                                    prepend-inner-icon="mdi-ip-network-outline"
                                                    :error-messages="
                                                        form.errors.ip_address
                                                    "
                                                />
                                            </v-col>
                                            <v-col cols="12" sm="4">
                                                <v-text-field
                                                    v-model.number="
                                                        form.snmp_port
                                                    "
                                                    label="Port"
                                                    type="number"
                                                    prepend-inner-icon="mdi-ethernet"
                                                />
                                            </v-col>
                                        </v-row>

                                        <v-text-field
                                            v-model="form.hostname"
                                            label="Hostname (Optional)"
                                            placeholder="e.g., server01.example.com"
                                            prepend-inner-icon="mdi-dns"
                                            class="mt-4"
                                        />

                                        <v-text-field
                                            v-model="form.gpu_oid"
                                            label="GPU OID (Optional)"
                                            placeholder="e.g., .1.3.6.1.4.1..."
                                            prepend-inner-icon="mdi-expansion-card"
                                            class="mt-4"
                                            hint="OID for GPU usage percentage"
                                            persistent-hint
                                        />

                                        <v-select
                                            v-model="form.device_group_id"
                                            label="Device Group (Optional)"
                                            :items="groups"
                                            item-title="name"
                                            item-value="id"
                                            clearable
                                            prepend-inner-icon="mdi-folder-outline"
                                            class="mt-4"
                                        />
                                    </v-col>
                                </v-row>
                            </v-card-text>
                        </v-window-item>

                        <!-- Step 2: SNMP Configuration -->
                        <v-window-item :value="2">
                            <v-card-text class="pa-6">
                                <div class="text-center mb-6">
                                    <v-avatar
                                        color="secondary"
                                        size="64"
                                        variant="tonal"
                                        class="mb-3"
                                    >
                                        <v-icon size="32">mdi-network</v-icon>
                                    </v-avatar>
                                    <h2 class="text-h5 font-weight-bold">
                                        SNMP Configuration
                                    </h2>
                                    <p class="text-body-2 text-medium-emphasis">
                                        Configure the SNMP protocol settings
                                    </p>
                                </div>

                                <v-row justify="center">
                                    <v-col cols="12" md="8">
                                        <!-- SNMP Version Selection -->
                                        <div class="mb-6">
                                            <label
                                                class="text-body-2 font-weight-medium d-block mb-3"
                                                >SNMP Version</label
                                            >
                                            <v-btn-toggle
                                                v-model="form.snmp_version"
                                                mandatory
                                                variant="outlined"
                                                divided
                                                class="w-100"
                                            >
                                                <v-btn
                                                    v-for="v in snmpVersions"
                                                    :key="v.value"
                                                    :value="v.value"
                                                    class="flex-grow-1"
                                                >
                                                    <div>
                                                        <div
                                                            class="font-weight-medium"
                                                        >
                                                            {{ v.title }}
                                                        </div>
                                                        <div
                                                            class="text-caption text-medium-emphasis"
                                                        >
                                                            {{ v.subtitle }}
                                                        </div>
                                                    </div>
                                                </v-btn>
                                            </v-btn-toggle>
                                        </div>

                                        <!-- SNMP v1/v2c -->
                                        <template v-if="!isV3">
                                            <v-text-field
                                                v-model="form.snmp_community"
                                                label="Community String"
                                                placeholder="e.g., public"
                                                prepend-inner-icon="mdi-key-outline"
                                                :error-messages="
                                                    form.errors.snmp_community
                                                "
                                            />
                                            <v-alert
                                                type="info"
                                                variant="tonal"
                                                class="mt-4"
                                            >
                                                <div class="text-body-2">
                                                    <strong>Tip:</strong> The
                                                    community string acts as a
                                                    password. Use 'public' for
                                                    read-only access on most
                                                    devices.
                                                </div>
                                            </v-alert>
                                        </template>

                                        <!-- SNMP v3 -->
                                        <template v-else>
                                            <v-select
                                                v-model="
                                                    form.snmp_security_level
                                                "
                                                label="Security Level"
                                                :items="securityLevels"
                                                item-title="title"
                                                item-value="value"
                                                class="mb-4"
                                            >
                                                <template
                                                    v-slot:item="{
                                                        props,
                                                        item,
                                                    }"
                                                >
                                                    <v-list-item v-bind="props">
                                                        <template
                                                            v-slot:prepend
                                                        >
                                                            <v-icon>{{
                                                                item.raw.icon
                                                            }}</v-icon>
                                                        </template>
                                                    </v-list-item>
                                                </template>
                                            </v-select>

                                            <v-text-field
                                                v-model="form.snmp_username"
                                                label="Username"
                                                prepend-inner-icon="mdi-account-outline"
                                                :error-messages="
                                                    form.errors.snmp_username
                                                "
                                                class="mb-4"
                                            />

                                            <v-row
                                                v-if="
                                                    form.snmp_security_level !==
                                                    'noAuthNoPriv'
                                                "
                                            >
                                                <v-col cols="12" sm="6">
                                                    <v-select
                                                        v-model="
                                                            form.snmp_auth_protocol
                                                        "
                                                        label="Auth Protocol"
                                                        :items="['MD5', 'SHA']"
                                                    />
                                                </v-col>
                                                <v-col cols="12" sm="6">
                                                    <v-text-field
                                                        v-model="
                                                            form.snmp_auth_password
                                                        "
                                                        label="Auth Password"
                                                        type="password"
                                                        prepend-inner-icon="mdi-lock-outline"
                                                    />
                                                </v-col>
                                            </v-row>

                                            <v-row
                                                v-if="
                                                    form.snmp_security_level ===
                                                    'authPriv'
                                                "
                                            >
                                                <v-col cols="12" sm="6">
                                                    <v-select
                                                        v-model="
                                                            form.snmp_priv_protocol
                                                        "
                                                        label="Privacy Protocol"
                                                        :items="['DES', 'AES']"
                                                    />
                                                </v-col>
                                                <v-col cols="12" sm="6">
                                                    <v-text-field
                                                        v-model="
                                                            form.snmp_priv_password
                                                        "
                                                        label="Privacy Password"
                                                        type="password"
                                                        prepend-inner-icon="mdi-shield-lock-outline"
                                                    />
                                                </v-col>
                                            </v-row>
                                        </template>
                                    </v-col>
                                </v-row>
                            </v-card-text>
                        </v-window-item>

                        <!-- Step 3: Test Connection -->
                        <v-window-item :value="3">
                            <v-card-text class="pa-6">
                                <div class="text-center py-8">
                                    <v-avatar
                                        :color="
                                            testResult?.success
                                                ? 'success'
                                                : testResult?.success === false
                                                  ? 'error'
                                                  : 'primary'
                                        "
                                        size="80"
                                        variant="tonal"
                                        class="mb-4"
                                    >
                                        <v-icon size="40">
                                            {{
                                                testResult?.success
                                                    ? "mdi-check-circle"
                                                    : testResult?.success ===
                                                        false
                                                      ? "mdi-close-circle"
                                                      : "mdi-connection"
                                            }}
                                        </v-icon>
                                    </v-avatar>
                                    <h2 class="text-h5 font-weight-bold mb-2">
                                        Test Connection
                                    </h2>
                                    <p
                                        class="text-body-2 text-medium-emphasis mb-6"
                                    >
                                        Verify that we can communicate with
                                        <code>{{ form.ip_address }}</code> via
                                        SNMP v{{ form.snmp_version }}
                                    </p>

                                    <v-btn
                                        :color="
                                            testResult?.success
                                                ? 'success'
                                                : 'primary'
                                        "
                                        size="large"
                                        :loading="testing"
                                        @click="testConnection"
                                        class="mb-6"
                                    >
                                        <v-icon start>mdi-lan-connect</v-icon>
                                        {{
                                            testResult
                                                ? "Test Again"
                                                : "Test Connection"
                                        }}
                                    </v-btn>

                                    <!-- Test Result -->
                                    <v-slide-y-transition>
                                        <v-card
                                            v-if="testResult"
                                            :color="
                                                testResult.success
                                                    ? 'success'
                                                    : 'error'
                                            "
                                            variant="tonal"
                                            max-width="500"
                                            class="mx-auto text-left"
                                        >
                                            <v-card-text class="pa-4">
                                                <div
                                                    class="d-flex align-center mb-2"
                                                >
                                                    <v-icon class="mr-2">
                                                        {{
                                                            testResult.success
                                                                ? "mdi-check-circle"
                                                                : "mdi-alert-circle"
                                                        }}
                                                    </v-icon>
                                                    <strong>{{
                                                        testResult.success
                                                            ? "Connection Successful!"
                                                            : "Connection Failed"
                                                    }}</strong>
                                                </div>
                                                <p class="text-body-2 mb-0">
                                                    {{ testResult.message }}
                                                </p>
                                                <p
                                                    v-if="testResult.suggestion"
                                                    class="text-body-2 mt-2 mb-0"
                                                >
                                                    <strong>Suggestion:</strong>
                                                    {{ testResult.suggestion }}
                                                </p>
                                                <div
                                                    v-if="
                                                        testResult.system_info
                                                            ?.sysDescr
                                                    "
                                                    class="mt-3 pa-3 rounded bg-surface"
                                                >
                                                    <div
                                                        class="text-caption text-medium-emphasis mb-1"
                                                    >
                                                        System Description
                                                    </div>
                                                    <div class="text-body-2">
                                                        {{
                                                            testResult
                                                                .system_info
                                                                .sysDescr
                                                        }}
                                                    </div>
                                                </div>
                                            </v-card-text>
                                        </v-card>
                                    </v-slide-y-transition>
                                </div>
                            </v-card-text>
                        </v-window-item>

                        <!-- Step 4: Finish -->
                        <v-window-item :value="4">
                            <v-card-text class="pa-6">
                                <div class="text-center mb-6">
                                    <v-avatar
                                        color="success"
                                        size="64"
                                        variant="tonal"
                                        class="mb-3"
                                    >
                                        <v-icon size="32"
                                            >mdi-check-circle</v-icon
                                        >
                                    </v-avatar>
                                    <h2 class="text-h5 font-weight-bold">
                                        Almost Done!
                                    </h2>
                                    <p class="text-body-2 text-medium-emphasis">
                                        Configure monitoring settings and save
                                        your device
                                    </p>
                                </div>

                                <v-row justify="center">
                                    <v-col cols="12" md="8">
                                        <v-select
                                            v-model="form.polling_interval"
                                            label="Polling Interval"
                                            :items="pollingIntervals"
                                            item-title="title"
                                            item-value="value"
                                            prepend-inner-icon="mdi-timer-outline"
                                            class="mb-4"
                                        >
                                            <template
                                                v-slot:item="{ props, item }"
                                            >
                                                <v-list-item v-bind="props">
                                                    <template v-slot:prepend>
                                                        <v-icon>{{
                                                            item.raw.icon
                                                        }}</v-icon>
                                                    </template>
                                                </v-list-item>
                                            </template>
                                        </v-select>

                                        <v-textarea
                                            v-model="form.notes"
                                            label="Notes (Optional)"
                                            placeholder="Add any notes about this device..."
                                            rows="3"
                                            prepend-inner-icon="mdi-note-text-outline"
                                        />

                                        <!-- Summary Card -->
                                        <v-card variant="outlined" class="mt-6">
                                            <v-card-title
                                                class="text-body-1 font-weight-medium"
                                            >
                                                <v-icon start
                                                    >mdi-clipboard-check-outline</v-icon
                                                >
                                                Configuration Summary
                                            </v-card-title>
                                            <v-divider />
                                            <v-list density="compact">
                                                <v-list-item>
                                                    <template v-slot:prepend>
                                                        <v-icon color="primary"
                                                            >mdi-server</v-icon
                                                        >
                                                    </template>
                                                    <v-list-item-title>{{
                                                        form.name
                                                    }}</v-list-item-title>
                                                    <v-list-item-subtitle
                                                        >Device
                                                        Name</v-list-item-subtitle
                                                    >
                                                </v-list-item>
                                                <v-list-item>
                                                    <template v-slot:prepend>
                                                        <v-icon color="primary"
                                                            >mdi-ip-network</v-icon
                                                        >
                                                    </template>
                                                    <v-list-item-title
                                                        >{{
                                                            form.ip_address
                                                        }}:{{
                                                            form.snmp_port
                                                        }}</v-list-item-title
                                                    >
                                                    <v-list-item-subtitle
                                                        >Address</v-list-item-subtitle
                                                    >
                                                </v-list-item>
                                                <v-list-item>
                                                    <template v-slot:prepend>
                                                        <v-icon color="primary"
                                                            >mdi-network</v-icon
                                                        >
                                                    </template>
                                                    <v-list-item-title
                                                        >SNMP v{{
                                                            form.snmp_version
                                                        }}</v-list-item-title
                                                    >
                                                    <v-list-item-subtitle
                                                        >Protocol</v-list-item-subtitle
                                                    >
                                                </v-list-item>
                                            </v-list>
                                        </v-card>
                                    </v-col>
                                </v-row>
                            </v-card-text>
                        </v-window-item>
                    </v-window>

                    <v-divider />

                    <!-- Navigation Buttons -->
                    <v-card-actions class="pa-5">
                        <v-btn v-if="step > 1" variant="text" @click="step--">
                            <v-icon start>mdi-arrow-left</v-icon>
                            Back
                        </v-btn>
                        <v-btn
                            v-else
                            variant="text"
                            @click="router.visit(route('devices.index'))"
                        >
                            Cancel
                        </v-btn>

                        <v-spacer />

                        <v-btn
                            v-if="step < 4"
                            color="primary"
                            :disabled="
                                (step === 1 && !canProceedStep1) ||
                                (step === 2 && !canProceedStep2)
                            "
                            @click="step++"
                        >
                            Continue
                            <v-icon end>mdi-arrow-right</v-icon>
                        </v-btn>
                        <v-btn
                            v-else
                            color="primary"
                            size="large"
                            :loading="form.processing"
                            @click="submit"
                        >
                            <v-icon start>mdi-check</v-icon>
                            Add Device
                        </v-btn>
                    </v-card-actions>
                </v-card>
            </v-col>
        </v-row>
    </AppLayout>
</template>

<style scoped>
.w-100 {
    width: 100%;
}
</style>
