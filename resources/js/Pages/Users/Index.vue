<script setup>
import { ref, watch, computed } from "vue";
import { Head, router } from "@inertiajs/vue3";
import AppLayout from "@/Layouts/AppLayout.vue";

const props = defineProps({
    users: Object, // Paginator object
    filters: Object,
});

const search = ref(props.filters.search || "");

// Simple debounce implementation
const debounce = (fn, delay) => {
    let timeoutId;
    return (...args) => {
        clearTimeout(timeoutId);
        timeoutId = setTimeout(() => fn(...args), delay);
    };
};

watch(
    search,
    debounce((value) => {
        router.get(
            route("users.index"),
            { search: value },
            { preserveState: true, replace: true },
        );
    }, 300),
);

const onPageChange = (page) => {
    router.visit(route("users.index", { page, search: search.value }), {
        preserveState: true,
    });
};

const getInitials = (name) => {
    return name
        ? name
              .split(" ")
              .map((n) => n[0])
              .join("")
              .toUpperCase()
              .substring(0, 2)
        : "??";
};

// Compute range for "Showing X to Y of Z results"
const showingRange = computed(() => {
    if (props.users.total === 0) return "No results";
    return `Showing ${props.users.from} to ${props.users.to} of ${props.users.total} results`;
});
</script>

<template>
    <Head title="User Management" />

    <AppLayout>
        <template #header>
            <div class="d-flex justify-space-between align-center">
                <div>
                    <h2
                        class="text-h5 font-weight-bold text-high-emphasis leading-tight"
                    >
                        User Management
                    </h2>
                    <div class="text-caption text-medium-emphasis mt-1">
                        Manage system access and roles
                    </div>
                </div>
                <v-btn
                    color="primary"
                    prepend-icon="mdi-account-plus"
                    elevation="2"
                    @click="router.visit(route('users.create'))"
                >
                    Add User
                </v-btn>
            </div>
        </template>

        <div class="py-6">
            <v-card class="rounded-lg elevation-2">
                <!-- Toolbar -->
                <v-toolbar
                    color="transparent"
                    density="comfortable"
                    class="px-4"
                >
                    <v-text-field
                        v-model="search"
                        density="compact"
                        variant="outlined"
                        placeholder="Search users..."
                        prepend-inner-icon="mdi-magnify"
                        single-line
                        hide-details
                        class="max-w-[300px]"
                        bg-color="surface"
                    ></v-text-field>
                    <v-spacer></v-spacer>
                    <div
                        class="text-caption text-medium-emphasis d-none d-sm-block"
                    >
                        {{ showingRange }}
                    </div>
                </v-toolbar>

                <v-divider></v-divider>

                <!-- Users Table -->
                <v-table hover>
                    <thead>
                        <tr class="bg-surface-variant">
                            <th
                                class="text-left font-weight-bold text-uppercase text-caption py-3"
                            >
                                User
                            </th>
                            <th
                                class="text-left font-weight-bold text-uppercase text-caption"
                            >
                                Role
                            </th>
                            <th
                                class="text-left font-weight-bold text-uppercase text-caption"
                            >
                                Joined
                            </th>
                            <th
                                class="text-right font-weight-bold text-uppercase text-caption"
                            >
                                Actions
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-if="users.data.length === 0">
                            <td
                                colspan="4"
                                class="text-center py-8 text-medium-emphasis"
                            >
                                <v-icon
                                    size="48"
                                    color="grey-lighten-1"
                                    class="mb-2"
                                    >mdi-account-off-outline</v-icon
                                >
                                <div>No users found matching your search.</div>
                            </td>
                        </tr>
                        <tr
                            v-for="user in users.data"
                            :key="user.id"
                            class="transition-colors"
                        >
                            <td class="py-3">
                                <div class="d-flex align-center">
                                    <v-avatar
                                        color="primary"
                                        variant="tonal"
                                        size="40"
                                        class="mr-3"
                                    >
                                        <span
                                            class="text-body-2 font-weight-bold"
                                            >{{ getInitials(user.name) }}</span
                                        >
                                    </v-avatar>
                                    <div>
                                        <div
                                            class="font-weight-medium text-body-2"
                                        >
                                            {{ user.name }}
                                        </div>
                                        <div
                                            class="text-caption text-medium-emphasis"
                                        >
                                            {{ user.email }}
                                        </div>
                                    </div>
                                </div>
                            </td>
                            <td>
                                <v-chip
                                    size="small"
                                    :color="
                                        user.roles.includes('admin')
                                            ? 'purple-darken-1'
                                            : 'blue-darken-1'
                                    "
                                    :prepend-icon="
                                        user.roles.includes('admin')
                                            ? 'mdi-shield-crown'
                                            : 'mdi-account'
                                    "
                                    variant="flat"
                                    class="text-uppercase font-weight-bold"
                                >
                                    {{ user.roles[0] || "User" }}
                                </v-chip>
                            </td>
                            <td class="text-body-2 text-medium-emphasis">
                                {{
                                    new Date(
                                        user.created_at,
                                    ).toLocaleDateString()
                                }}
                            </td>
                            <td class="text-right">
                                <v-btn
                                    icon
                                    size="small"
                                    variant="text"
                                    color="primary"
                                    class="mr-1"
                                    @click="
                                        router.visit(
                                            route('users.edit', user.id),
                                        )
                                    "
                                >
                                    <v-icon>mdi-pencil</v-icon>
                                    <v-tooltip activator="parent" location="top"
                                        >Edit User</v-tooltip
                                    >
                                </v-btn>
                                <v-btn
                                    icon
                                    size="small"
                                    variant="text"
                                    color="error"
                                    @click="
                                        router.delete(
                                            route('users.destroy', user.id),
                                            {
                                                onBefore: () =>
                                                    confirm(
                                                        'Are you sure you want to delete this user? This action cannot be undone.',
                                                    ),
                                            },
                                        )
                                    "
                                >
                                    <v-icon>mdi-delete</v-icon>
                                    <v-tooltip activator="parent" location="top"
                                        >Delete User</v-tooltip
                                    >
                                </v-btn>
                            </td>
                        </tr>
                    </tbody>
                </v-table>

                <v-divider></v-divider>

                <!-- Pagination -->
                <div
                    class="d-flex align-center justify-space-between pa-4"
                    v-if="users.total > 0"
                >
                    <div
                        class="text-caption text-medium-emphasis d-none d-sm-block"
                    >
                        Page {{ users.current_page }} of {{ users.last_page }}
                    </div>
                    <v-pagination
                        v-model="users.current_page"
                        :length="users.last_page"
                        :total-visible="5"
                        density="compact"
                        active-color="primary"
                        variant="tonal"
                        @update:model-value="onPageChange"
                    ></v-pagination>
                </div>
            </v-card>
        </div>
    </AppLayout>
</template>

<style scoped>
.v-table__wrapper {
    overflow-x: auto;
}
</style>
