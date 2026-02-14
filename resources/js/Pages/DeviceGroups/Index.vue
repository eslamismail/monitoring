<script setup>
import { ref, computed } from "vue";
import { Head, useForm, router } from "@inertiajs/vue3";
import AppLayout from "@/Layouts/AppLayout.vue";

const props = defineProps({
    groups: Array,
});

const search = ref("");
const dialog = ref(false);
const deleteDialog = ref(false);
const editingGroup = ref(null);
const groupToDelete = ref(null);

const form = useForm({
    name: "",
    description: "",
    color: "#0097A7",
});

const openDialog = (group = null) => {
    editingGroup.value = group;
    if (group) {
        form.name = group.name;
        form.description = group.description;
        form.color = group.color || "#0097A7";
    } else {
        form.reset();
    }
    dialog.value = true;
};

const closeDialog = () => {
    dialog.value = false;
    form.reset();
    editingGroup.value = null;
};

const saveGroup = () => {
    if (editingGroup.value) {
        form.put(route("device-groups.update", editingGroup.value.id), {
            onSuccess: () => closeDialog(),
        });
    } else {
        form.post(route("device-groups.store"), {
            onSuccess: () => closeDialog(),
        });
    }
};

const confirmDelete = (group) => {
    groupToDelete.value = group;
    deleteDialog.value = true;
};

const deleteGroup = () => {
    if (groupToDelete.value) {
        router.delete(route("device-groups.destroy", groupToDelete.value.id), {
            onSuccess: () => {
                deleteDialog.value = false;
                groupToDelete.value = null;
            },
        });
    }
};

const filteredGroups = computed(() => {
    if (!search.value) return props.groups;
    const s = search.value.toLowerCase();
    return props.groups.filter(
        (g) =>
            g.name.toLowerCase().includes(s) ||
            (g.description && g.description.toLowerCase().includes(s)),
    );
});

const colors = [
    "#0097A7",
    "#00ACC1",
    "#0288D1",
    "#1976D2",
    "#388E3C",
    "#43A047",
    "#FBC02D",
    "#FFA000",
    "#F57C00",
    "#E64A19",
    "#D32F2F",
    "#C2185B",
    "#7B1FA2",
    "#512DA8",
    "#455A64",
];
</script>

<template>
    <Head title="Device Groups" />

    <AppLayout>
        <!-- Page Header -->
        <div class="d-flex align-center justify-space-between mb-6">
            <div>
                <h1 class="text-h4 font-weight-bold mb-1">Device Groups</h1>
                <p class="text-body-2 text-medium-emphasis mb-0">
                    Organize your devices into logical categories
                </p>
            </div>
            <v-btn
                color="primary"
                prepend-icon="mdi-plus"
                @click="openDialog()"
                elevation="0"
            >
                Create Group
            </v-btn>
        </div>

        <!-- Search and Stats -->
        <v-row class="mb-6">
            <v-col cols="12" md="8">
                <v-text-field
                    v-model="search"
                    label="Search groups..."
                    prepend-inner-icon="mdi-magnify"
                    variant="outlined"
                    hide-details
                    clearable
                    bg-color="surface"
                />
            </v-col>
            <v-col cols="12" md="4">
                <v-card
                    variant="tonal"
                    color="primary"
                    class="h-100 d-flex align-center px-4 py-2"
                >
                    <v-icon size="32" class="mr-3"
                        >mdi-folder-network-outline</v-icon
                    >
                    <div>
                        <div class="text-h6 font-weight-bold">
                            {{ groups.length }}
                        </div>
                        <div class="text-caption">Total Groups</div>
                    </div>
                </v-card>
            </v-col>
        </v-row>

        <!-- Groups Grid -->
        <v-row v-if="filteredGroups.length">
            <v-col
                v-for="group in filteredGroups"
                :key="group.id"
                cols="12"
                sm="6"
                lg="4"
            >
                <v-card class="h-100 hover-lift border">
                    <div
                        :style="{ backgroundColor: group.color, height: '4px' }"
                    ></div>
                    <v-card-text class="pa-5">
                        <div class="d-flex align-start mb-4">
                            <v-avatar
                                :color="group.color"
                                size="48"
                                variant="tonal"
                                rounded="lg"
                                class="mr-4"
                            >
                                <v-icon size="28">mdi-folder</v-icon>
                            </v-avatar>
                            <div class="flex-grow-1 overflow-hidden">
                                <h3
                                    class="text-h6 font-weight-bold text-truncate mb-1"
                                >
                                    {{ group.name }}
                                </h3>
                                <div class="text-caption text-medium-emphasis">
                                    {{ group.devices_count || 0 }} Devices
                                </div>
                            </div>
                            <v-menu location="bottom end">
                                <template v-slot:activator="{ props }">
                                    <v-btn
                                        icon="mdi-dots-vertical"
                                        variant="text"
                                        size="small"
                                        v-bind="props"
                                    ></v-btn>
                                </template>
                                <v-list density="compact" min-width="120">
                                    <v-list-item
                                        prepend-icon="mdi-pencil-outline"
                                        title="Edit"
                                        @click="openDialog(group)"
                                    ></v-list-item>
                                    <v-list-item
                                        prepend-icon="mdi-delete-outline"
                                        title="Delete"
                                        class="text-error"
                                        @click="confirmDelete(group)"
                                    ></v-list-item>
                                </v-list>
                            </v-menu>
                        </div>

                        <p
                            class="text-body-2 text-medium-emphasis mb-6 line-clamp-2"
                            style="min-height: 40px"
                        >
                            {{
                                group.description || "No description provided."
                            }}
                        </p>

                        <div class="d-flex align-center justify-space-between">
                            <v-btn
                                variant="text"
                                size="small"
                                color="primary"
                                class="px-0"
                                @click="
                                    router.visit(
                                        route('devices.index', {
                                            group: group.id,
                                        }),
                                    )
                                "
                            >
                                View Devices
                                <v-icon end size="14">mdi-arrow-right</v-icon>
                            </v-btn>

                            <div class="d-flex align-center">
                                <v-tooltip text="Online Devices" location="top">
                                    <template v-slot:activator="{ props }">
                                        <div
                                            v-bind="props"
                                            class="d-flex align-center mr-3"
                                        >
                                            <v-icon
                                                color="success"
                                                size="14"
                                                class="mr-1"
                                                >mdi-circle</v-icon
                                            >
                                            <span class="text-caption">{{
                                                group.online_count || 0
                                            }}</span>
                                        </div>
                                    </template>
                                </v-tooltip>
                            </div>
                        </div>
                    </v-card-text>
                </v-card>
            </v-col>
        </v-row>

        <!-- Empty State -->
        <v-card v-else class="text-center pa-12 border">
            <v-icon size="64" color="grey-lighten-1" class="mb-4"
                >mdi-folder-open-outline</v-icon
            >
            <h3 class="text-h6 font-weight-medium">No groups found</h3>
            <p class="text-body-2 text-medium-emphasis mb-6">
                {{
                    search
                        ? "Try adjusting your search terms."
                        : "Create your first device group to start organizing your infrastructure."
                }}
            </p>
            <v-btn
                v-if="!search"
                color="primary"
                prepend-icon="mdi-plus"
                @click="openDialog()"
            >
                Create Group
            </v-btn>
            <v-btn v-else variant="text" @click="search = ''">
                Clear Search
            </v-btn>
        </v-card>

        <!-- Create/Edit Dialog -->
        <v-dialog v-model="dialog" max-width="500">
            <v-card rounded="lg">
                <v-card-title class="pa-6 pb-2">
                    <span class="text-h5 font-weight-bold">
                        {{ editingGroup ? "Edit Group" : "Create New Group" }}
                    </span>
                </v-card-title>

                <v-card-text class="pa-6 pt-2">
                    <form @submit.prevent="saveGroup">
                        <v-text-field
                            v-model="form.name"
                            label="Group Name"
                            variant="outlined"
                            class="mb-4"
                            :error-messages="form.errors.name"
                            persistent-placeholder
                            placeholder="e.g. Core Switches"
                        />

                        <v-textarea
                            v-model="form.description"
                            label="Description"
                            variant="outlined"
                            class="mb-4"
                            rows="3"
                            :error-messages="form.errors.description"
                            persistent-placeholder
                            placeholder="Briefly describe what this group contains..."
                        />

                        <div class="mb-4">
                            <label
                                class="text-caption text-medium-emphasis mb-2 d-block"
                                >Group Color</label
                            >
                            <div class="d-flex flex-wrap gap-2">
                                <div
                                    v-for="color in colors"
                                    :key="color"
                                    class="color-swatch"
                                    :class="{ active: form.color === color }"
                                    :style="{ backgroundColor: color }"
                                    @click="form.color = color"
                                >
                                    <v-icon
                                        v-if="form.color === color"
                                        size="14"
                                        color="white"
                                        >mdi-check</v-icon
                                    >
                                </div>
                            </div>
                        </div>
                    </form>
                </v-card-text>

                <v-divider />

                <v-card-actions class="pa-6">
                    <v-spacer />
                    <v-btn
                        variant="text"
                        @click="closeDialog"
                        :disabled="form.processing"
                        >Cancel</v-btn
                    >
                    <v-btn
                        color="primary"
                        @click="saveGroup"
                        :loading="form.processing"
                        elevation="0"
                    >
                        {{ editingGroup ? "Update Group" : "Create Group" }}
                    </v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>

        <!-- Delete Confirmation Dialog -->
        <v-dialog v-model="deleteDialog" max-width="400">
            <v-card rounded="lg">
                <v-card-title
                    class="pa-6 pb-2 text-h6 font-weight-bold d-flex align-center"
                >
                    <v-icon color="error" class="mr-2"
                        >mdi-alert-circle-outline</v-icon
                    >
                    Delete Group?
                </v-card-title>
                <v-card-text class="pa-6 pt-2 text-body-2">
                    Are you sure you want to delete the group
                    <strong>"{{ groupToDelete?.name }}"</strong>? Devices in
                    this group will not be deleted, but they will no longer be
                    categorized.
                </v-card-text>
                <v-card-actions class="pa-6 pt-0">
                    <v-spacer />
                    <v-btn variant="text" @click="deleteDialog = false"
                        >Cancel</v-btn
                    >
                    <v-btn
                        color="error"
                        variant="flat"
                        @click="deleteGroup"
                        elevation="0"
                        >Delete Group</v-btn
                    >
                </v-card-actions>
            </v-card>
        </v-dialog>
    </AppLayout>
</template>

<style scoped>
.hover-lift {
    transition:
        transform 0.2s ease,
        box-shadow 0.2s ease;
}

.hover-lift:hover {
    transform: translateY(-4px);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12) !important;
}

.color-swatch {
    width: 24px;
    height: 24px;
    border-radius: 4px;
    cursor: pointer;
    display: flex;
    align-center: center;
    justify-content: center;
    transition: transform 0.1s ease;
    border: 2px solid transparent;
}

.color-swatch:hover {
    transform: scale(1.15);
}

.color-swatch.active {
    border-color: rgba(255, 255, 255, 0.8);
    box-shadow: 0 0 0 2px rgba(0, 0, 0, 0.1);
}

.line-clamp-2 {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
}

.gap-2 {
    gap: 8px;
}
</style>
