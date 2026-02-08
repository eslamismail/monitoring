<script setup>
import { ref, computed } from "vue";
import { Head, useForm, usePage, router, Link } from "@inertiajs/vue3";
import AppLayout from "@/Layouts/AppLayout.vue";

const props = defineProps({
    mustVerifyEmail: Boolean,
    status: String,
});

const user = usePage().props.auth.user;

// Profile form
const profileForm = useForm({
    name: user.name,
    email: user.email,
});

// Password form
const passwordForm = useForm({
    current_password: "",
    password: "",
    password_confirmation: "",
});

// Delete form
const deleteForm = useForm({
    password: "",
});

// State
const showCurrentPassword = ref(false);
const showNewPassword = ref(false);
const showConfirmPassword = ref(false);
const showDeletePassword = ref(false);
const deleteDialog = ref(false);
const successSnackbar = ref(false);
const successMessage = ref("");

// Password strength
const passwordStrength = computed(() => {
    const password = passwordForm.password;
    if (!password) return { score: 0, label: "", color: "grey" };

    let score = 0;
    if (password.length >= 8) score++;
    if (password.length >= 12) score++;
    if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
    if (/\d/.test(password)) score++;
    if (/[^a-zA-Z0-9]/.test(password)) score++;

    const levels = [
        { label: "Very Weak", color: "error" },
        { label: "Weak", color: "error" },
        { label: "Fair", color: "warning" },
        { label: "Good", color: "success" },
        { label: "Strong", color: "success" },
    ];

    return { score: score * 20, ...levels[Math.min(score, levels.length - 1)] };
});

const updateProfile = () => {
    profileForm.patch(route("profile.update"), {
        preserveScroll: true,
        onSuccess: () => {
            successMessage.value = "Profile updated successfully!";
            successSnackbar.value = true;
        },
    });
};

const updatePassword = () => {
    passwordForm.put(route("password.update"), {
        preserveScroll: true,
        onSuccess: () => {
            passwordForm.reset();
            successMessage.value = "Password updated successfully!";
            successSnackbar.value = true;
        },
    });
};

const deleteAccount = () => {
    deleteForm.delete(route("profile.destroy"), {
        preserveScroll: true,
        onSuccess: () => {
            deleteDialog.value = false;
        },
    });
};

const resendVerification = () => {
    router.post(route("verification.send"));
};
</script>

<template>
    <Head title="Profile Settings" />

    <AppLayout>
        <!-- Page Header -->
        <div class="mb-8">
            <div class="d-flex align-center mb-2">
                <v-avatar
                    color="primary"
                    size="64"
                    variant="tonal"
                    class="mr-4"
                >
                    <v-icon size="32">mdi-account-circle</v-icon>
                </v-avatar>
                <div>
                    <h1 class="text-h4 font-weight-bold mb-1">
                        Profile Settings
                    </h1>
                    <p class="text-body-2 text-medium-emphasis mb-0">
                        Manage your account settings and preferences
                    </p>
                </div>
            </div>
        </div>

        <v-row>
            <!-- Left Column - Profile Info & Password -->
            <v-col cols="12" lg="8">
                <!-- Profile Information Card -->
                <v-card class="mb-6 profile-card">
                    <v-card-title class="d-flex align-center pa-5 pb-3">
                        <v-avatar
                            color="primary"
                            size="40"
                            variant="tonal"
                            class="mr-3"
                        >
                            <v-icon size="20">mdi-account-edit</v-icon>
                        </v-avatar>
                        <div>
                            <div class="text-body-1 font-weight-medium">
                                Profile Information
                            </div>
                            <div class="text-caption text-medium-emphasis">
                                Update your account's profile information and
                                email address
                            </div>
                        </div>
                    </v-card-title>

                    <v-card-text class="pa-5 pt-0">
                        <v-form @submit.prevent="updateProfile">
                            <v-row>
                                <v-col cols="12" md="6">
                                    <v-text-field
                                        v-model="profileForm.name"
                                        label="Full Name"
                                        prepend-inner-icon="mdi-account-outline"
                                        :error-messages="
                                            profileForm.errors.name
                                        "
                                        variant="outlined"
                                        density="comfortable"
                                    />
                                </v-col>
                                <v-col cols="12" md="6">
                                    <v-text-field
                                        v-model="profileForm.email"
                                        label="Email Address"
                                        type="email"
                                        prepend-inner-icon="mdi-email-outline"
                                        :error-messages="
                                            profileForm.errors.email
                                        "
                                        variant="outlined"
                                        density="comfortable"
                                    />
                                </v-col>
                            </v-row>

                            <!-- Email Verification Notice -->
                            <v-alert
                                v-if="
                                    mustVerifyEmail && !user.email_verified_at
                                "
                                type="warning"
                                variant="tonal"
                                class="mt-4"
                            >
                                <div class="d-flex align-center">
                                    <div class="flex-grow-1">
                                        <div class="font-weight-medium">
                                            Email Not Verified
                                        </div>
                                        <div class="text-caption">
                                            Please verify your email address to
                                            access all features
                                        </div>
                                    </div>
                                    <v-btn
                                        variant="text"
                                        size="small"
                                        @click="resendVerification"
                                    >
                                        Resend Link
                                    </v-btn>
                                </div>
                            </v-alert>

                            <v-alert
                                v-if="status === 'verification-link-sent'"
                                type="success"
                                variant="tonal"
                                class="mt-4"
                            >
                                A new verification link has been sent to your
                                email address.
                            </v-alert>

                            <div class="d-flex justify-end mt-6">
                                <v-btn
                                    color="primary"
                                    type="submit"
                                    :loading="profileForm.processing"
                                    prepend-icon="mdi-check"
                                >
                                    Save Changes
                                </v-btn>
                            </div>
                        </v-form>
                    </v-card-text>
                </v-card>

                <!-- Password Update Card -->
                <v-card class="mb-6 profile-card">
                    <v-card-title class="d-flex align-center pa-5 pb-3">
                        <v-avatar
                            color="secondary"
                            size="40"
                            variant="tonal"
                            class="mr-3"
                        >
                            <v-icon size="20">mdi-lock-outline</v-icon>
                        </v-avatar>
                        <div>
                            <div class="text-body-1 font-weight-medium">
                                Update Password
                            </div>
                            <div class="text-caption text-medium-emphasis">
                                Ensure your account is using a strong, secure
                                password
                            </div>
                        </div>
                    </v-card-title>

                    <v-card-text class="pa-5 pt-0">
                        <v-form @submit.prevent="updatePassword">
                            <v-text-field
                                v-model="passwordForm.current_password"
                                label="Current Password"
                                :type="
                                    showCurrentPassword ? 'text' : 'password'
                                "
                                prepend-inner-icon="mdi-lock-outline"
                                :append-inner-icon="
                                    showCurrentPassword
                                        ? 'mdi-eye-off'
                                        : 'mdi-eye'
                                "
                                @click:append-inner="
                                    showCurrentPassword = !showCurrentPassword
                                "
                                :error-messages="
                                    passwordForm.errors.current_password
                                "
                                variant="outlined"
                                density="comfortable"
                                class="mb-4"
                            />

                            <v-row>
                                <v-col cols="12" md="6">
                                    <v-text-field
                                        v-model="passwordForm.password"
                                        label="New Password"
                                        :type="
                                            showNewPassword
                                                ? 'text'
                                                : 'password'
                                        "
                                        prepend-inner-icon="mdi-lock-plus-outline"
                                        :append-inner-icon="
                                            showNewPassword
                                                ? 'mdi-eye-off'
                                                : 'mdi-eye'
                                        "
                                        @click:append-inner="
                                            showNewPassword = !showNewPassword
                                        "
                                        :error-messages="
                                            passwordForm.errors.password
                                        "
                                        variant="outlined"
                                        density="comfortable"
                                    />

                                    <!-- Password Strength Indicator -->
                                    <div
                                        v-if="passwordForm.password"
                                        class="mt-2"
                                    >
                                        <div
                                            class="d-flex align-center justify-space-between mb-1"
                                        >
                                            <span class="text-caption"
                                                >Password Strength</span
                                            >
                                            <span
                                                class="text-caption font-weight-medium"
                                                :class="`text-${passwordStrength.color}`"
                                            >
                                                {{ passwordStrength.label }}
                                            </span>
                                        </div>
                                        <v-progress-linear
                                            :model-value="
                                                passwordStrength.score
                                            "
                                            :color="passwordStrength.color"
                                            height="4"
                                            rounded
                                        />
                                    </div>
                                </v-col>
                                <v-col cols="12" md="6">
                                    <v-text-field
                                        v-model="
                                            passwordForm.password_confirmation
                                        "
                                        label="Confirm New Password"
                                        :type="
                                            showConfirmPassword
                                                ? 'text'
                                                : 'password'
                                        "
                                        prepend-inner-icon="mdi-lock-check-outline"
                                        :append-inner-icon="
                                            showConfirmPassword
                                                ? 'mdi-eye-off'
                                                : 'mdi-eye'
                                        "
                                        @click:append-inner="
                                            showConfirmPassword =
                                                !showConfirmPassword
                                        "
                                        :error-messages="
                                            passwordForm.errors
                                                .password_confirmation
                                        "
                                        variant="outlined"
                                        density="comfortable"
                                    />
                                </v-col>
                            </v-row>

                            <div class="d-flex justify-end mt-6">
                                <v-btn
                                    color="primary"
                                    type="submit"
                                    :loading="passwordForm.processing"
                                    :disabled="
                                        !passwordForm.current_password ||
                                        !passwordForm.password
                                    "
                                    prepend-icon="mdi-lock-reset"
                                >
                                    Update Password
                                </v-btn>
                            </div>
                        </v-form>
                    </v-card-text>
                </v-card>
            </v-col>

            <!-- Right Column - Account Info & Danger Zone -->
            <v-col cols="12" lg="4">
                <!-- Account Info Card -->
                <v-card class="mb-6 profile-card">
                    <v-card-title class="d-flex align-center pa-5 pb-3">
                        <v-avatar
                            color="info"
                            size="40"
                            variant="tonal"
                            class="mr-3"
                        >
                            <v-icon size="20">mdi-badge-account-outline</v-icon>
                        </v-avatar>
                        <div class="text-body-1 font-weight-medium">
                            Account Details
                        </div>
                    </v-card-title>

                    <v-list density="compact" class="pa-3 pt-0">
                        <v-list-item rounded="lg">
                            <template v-slot:prepend>
                                <v-icon color="primary" size="20"
                                    >mdi-account</v-icon
                                >
                            </template>
                            <v-list-item-subtitle class="text-caption"
                                >Name</v-list-item-subtitle
                            >
                            <v-list-item-title class="font-weight-medium">{{
                                user.name
                            }}</v-list-item-title>
                        </v-list-item>

                        <v-list-item rounded="lg">
                            <template v-slot:prepend>
                                <v-icon color="primary" size="20"
                                    >mdi-email</v-icon
                                >
                            </template>
                            <v-list-item-subtitle class="text-caption"
                                >Email</v-list-item-subtitle
                            >
                            <v-list-item-title class="font-weight-medium">{{
                                user.email
                            }}</v-list-item-title>
                            <template v-slot:append>
                                <v-chip
                                    v-if="user.email_verified_at"
                                    size="x-small"
                                    color="success"
                                    variant="tonal"
                                >
                                    Verified
                                </v-chip>
                                <v-chip
                                    v-else
                                    size="x-small"
                                    color="warning"
                                    variant="tonal"
                                >
                                    Unverified
                                </v-chip>
                            </template>
                        </v-list-item>

                        <v-list-item rounded="lg">
                            <template v-slot:prepend>
                                <v-icon color="primary" size="20"
                                    >mdi-calendar</v-icon
                                >
                            </template>
                            <v-list-item-subtitle class="text-caption"
                                >Member Since</v-list-item-subtitle
                            >
                            <v-list-item-title class="font-weight-medium">
                                {{
                                    new Date(
                                        user.created_at,
                                    ).toLocaleDateString("en-US", {
                                        year: "numeric",
                                        month: "long",
                                        day: "numeric",
                                    })
                                }}
                            </v-list-item-title>
                        </v-list-item>
                    </v-list>
                </v-card>

                <!-- Security Tips Card -->
                <v-card class="mb-6 profile-card">
                    <v-card-title class="d-flex align-center pa-5 pb-3">
                        <v-avatar
                            color="success"
                            size="40"
                            variant="tonal"
                            class="mr-3"
                        >
                            <v-icon size="20">mdi-shield-check-outline</v-icon>
                        </v-avatar>
                        <div class="text-body-1 font-weight-medium">
                            Security Tips
                        </div>
                    </v-card-title>

                    <v-card-text class="pa-5 pt-0">
                        <v-list density="compact">
                            <v-list-item class="px-0">
                                <template v-slot:prepend>
                                    <v-icon color="success" size="18"
                                        >mdi-check-circle</v-icon
                                    >
                                </template>
                                <v-list-item-title class="text-body-2">
                                    Use a unique password
                                </v-list-item-title>
                            </v-list-item>
                            <v-list-item class="px-0">
                                <template v-slot:prepend>
                                    <v-icon color="success" size="18"
                                        >mdi-check-circle</v-icon
                                    >
                                </template>
                                <v-list-item-title class="text-body-2">
                                    Enable two-factor authentication
                                </v-list-item-title>
                            </v-list-item>
                            <v-list-item class="px-0">
                                <template v-slot:prepend>
                                    <v-icon color="success" size="18"
                                        >mdi-check-circle</v-icon
                                    >
                                </template>
                                <v-list-item-title class="text-body-2">
                                    Verify your email address
                                </v-list-item-title>
                            </v-list-item>
                        </v-list>
                    </v-card-text>
                </v-card>

                <!-- Danger Zone Card -->
                <v-card class="danger-zone-card">
                    <v-card-title class="d-flex align-center pa-5 pb-3">
                        <v-avatar
                            color="error"
                            size="40"
                            variant="tonal"
                            class="mr-3"
                        >
                            <v-icon size="20">mdi-alert-octagon-outline</v-icon>
                        </v-avatar>
                        <div class="text-body-1 font-weight-medium text-error">
                            Danger Zone
                        </div>
                    </v-card-title>

                    <v-card-text class="pa-5 pt-0">
                        <p class="text-body-2 text-medium-emphasis mb-4">
                            Once you delete your account, there is no going
                            back. All your data will be permanently removed.
                        </p>
                        <v-btn
                            color="error"
                            variant="outlined"
                            @click="deleteDialog = true"
                            prepend-icon="mdi-delete-forever"
                            block
                        >
                            Delete Account
                        </v-btn>
                    </v-card-text>
                </v-card>
            </v-col>
        </v-row>

        <!-- Delete Account Dialog -->
        <v-dialog v-model="deleteDialog" max-width="500" persistent>
            <v-card>
                <v-card-title class="d-flex align-center pa-5">
                    <v-avatar
                        color="error"
                        size="48"
                        variant="tonal"
                        class="mr-3"
                    >
                        <v-icon>mdi-alert</v-icon>
                    </v-avatar>
                    <div>
                        <div class="text-h6">Delete Account</div>
                        <div class="text-caption text-medium-emphasis">
                            This action cannot be undone
                        </div>
                    </div>
                </v-card-title>

                <v-divider />

                <v-card-text class="pa-5">
                    <v-alert type="error" variant="tonal" class="mb-4">
                        <div class="font-weight-medium">Warning!</div>
                        <div class="text-body-2">
                            Deleting your account will permanently remove all
                            your data, devices, alerts, and monitoring history.
                        </div>
                    </v-alert>

                    <p class="text-body-2 mb-4">
                        Please enter your password to confirm you want to delete
                        your account.
                    </p>

                    <v-text-field
                        v-model="deleteForm.password"
                        label="Password"
                        :type="showDeletePassword ? 'text' : 'password'"
                        prepend-inner-icon="mdi-lock-outline"
                        :append-inner-icon="
                            showDeletePassword ? 'mdi-eye-off' : 'mdi-eye'
                        "
                        @click:append-inner="
                            showDeletePassword = !showDeletePassword
                        "
                        :error-messages="deleteForm.errors.password"
                        variant="outlined"
                        density="comfortable"
                    />
                </v-card-text>

                <v-divider />

                <v-card-actions class="pa-4">
                    <v-spacer />
                    <v-btn
                        variant="text"
                        @click="
                            deleteDialog = false;
                            deleteForm.reset();
                        "
                    >
                        Cancel
                    </v-btn>
                    <v-btn
                        color="error"
                        :loading="deleteForm.processing"
                        :disabled="!deleteForm.password"
                        @click="deleteAccount"
                    >
                        Delete Account
                    </v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>

        <!-- Success Snackbar -->
        <v-snackbar
            v-model="successSnackbar"
            color="success"
            :timeout="3000"
            location="top right"
        >
            <div class="d-flex align-center">
                <v-icon class="mr-2">mdi-check-circle</v-icon>
                {{ successMessage }}
            </div>
        </v-snackbar>
    </AppLayout>
</template>

<style scoped>
.profile-card {
    transition: all 0.3s ease;
}

.profile-card:hover {
    transform: translateY(-2px);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
}

.danger-zone-card {
    border: 1px solid rgba(var(--v-theme-error), 0.3);
    background: linear-gradient(
        135deg,
        rgba(var(--v-theme-error), 0.02) 0%,
        rgba(var(--v-theme-error), 0.05) 100%
    );
}
</style>
