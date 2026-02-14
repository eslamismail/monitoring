<script setup>
import { Head, useForm } from "@inertiajs/vue3";
import AppLayout from "@/Layouts/AppLayout.vue";

const props = defineProps({
    roles: Array,
});

const form = useForm({
    name: "",
    email: "",
    password: "",
    password_confirmation: "",
    role: "user",
});

const submit = () => {
    form.post(route("users.store"));
};
</script>

<template>
    <Head title="Create User" />

    <AppLayout>
        <template #header>
            <h2 class="text-h5 font-weight-bold text-gray-800 leading-tight">
                Create User
            </h2>
        </template>

        <div class="py-6">
            <v-card class="max-w-2xl mx-auto pa-6">
                <form @submit.prevent="submit">
                    <!-- Name -->
                    <div class="mb-4">
                        <v-text-field
                            v-model="form.name"
                            label="Name"
                            variant="outlined"
                            :error-messages="form.errors.name"
                            required
                        ></v-text-field>
                    </div>

                    <!-- Email -->
                    <div class="mb-4">
                        <v-text-field
                            v-model="form.email"
                            label="Email"
                            type="email"
                            variant="outlined"
                            :error-messages="form.errors.email"
                            required
                        ></v-text-field>
                    </div>

                    <!-- Role -->
                    <div class="mb-4">
                        <v-select
                            v-model="form.role"
                            :items="roles"
                            label="Role"
                            variant="outlined"
                            :error-messages="form.errors.role"
                            required
                        ></v-select>
                    </div>

                    <!-- Password -->
                    <div class="mb-4">
                        <v-text-field
                            v-model="form.password"
                            label="Password"
                            type="password"
                            variant="outlined"
                            :error-messages="form.errors.password"
                            required
                        ></v-text-field>
                    </div>

                    <!-- Confirm Password -->
                    <div class="mb-6">
                        <v-text-field
                            v-model="form.password_confirmation"
                            label="Confirm Password"
                            type="password"
                            variant="outlined"
                            :error-messages="form.errors.password_confirmation"
                            required
                        ></v-text-field>
                    </div>

                    <div class="d-flex justify-end gap-2">
                        <v-btn
                            variant="text"
                            @click="form.reset()"
                            :disabled="form.processing"
                        >
                            Reset
                        </v-btn>
                        <v-btn
                            color="primary"
                            type="submit"
                            :loading="form.processing"
                        >
                            Create User
                        </v-btn>
                    </div>
                </form>
            </v-card>
        </div>
    </AppLayout>
</template>
