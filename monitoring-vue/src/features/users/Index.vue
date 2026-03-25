<script setup lang="ts">
import { ref, onMounted } from "vue";
import { userService } from "@api";
import PageHeader from "@common/PageHeader.vue";
import ConfirmDialog from "@base/ConfirmDialog.vue";

const users = ref([]);
const loading = ref(false);
const deleteDialog = ref(false);
const userToDelete = ref<any>(null);

const tableHeaders = [
  { title: "Name", key: "name" },
  { title: "Email", key: "email" },
  { title: "Role", key: "role" },
  { title: "Actions", key: "actions", sortable: false, align: "end" as const },
];

const fetchUsers = async () => {
  loading.value = true;
  try {
    const res = await userService.getAll();
    users.value = Array.isArray(res) ? res : res.data;
  } catch (err) {
    console.error(err);
  } finally {
    loading.value = false;
  }
};

onMounted(fetchUsers);

const confirmDelete = (user: any) => {
  userToDelete.value = user;
  deleteDialog.value = true;
};

const deleteUser = async () => {
  if (userToDelete.value) {
    await userService.delete(userToDelete.value.id);
    deleteDialog.value = false;
    userToDelete.value = null;
    fetchUsers();
  }
};
</script>

<template>
  <div>
    <PageHeader title="Users Management" subtitle="Manage system administrators and operators" />
    
    <v-card class="mt-6" elevation="0" rounded="xl" border>
      <v-data-table
        :loading="loading"
        :headers="tableHeaders"
        :items="users"
        hover
      >
        <template v-slot:item.role="{ item }">
          <div class="d-flex gap-1" v-if="item.roles?.length">
            <v-chip v-for="role in item.roles" :key="role.id" size="small" :color="role.name === 'admin' ? 'primary' : 'secondary'">
              {{ role.name }}
            </v-chip>
          </div>
          <span v-else class="text-caption text-medium-emphasis">No Roles</span>
        </template>
        <template v-slot:item.actions="{ item }">
          <v-btn icon size="small" variant="text" color="error" @click="confirmDelete(item)">
            <v-icon size="16">mdi-delete-outline</v-icon>
          </v-btn>
        </template>
      </v-data-table>
    </v-card>

    <ConfirmDialog
      v-model="deleteDialog"
      title="Delete User?"
      :message="`Permanently delete ${userToDelete?.name}?`"
      confirm-text="Delete"
      confirm-color="error"
      @confirm="deleteUser"
    />
  </div>
</template>
