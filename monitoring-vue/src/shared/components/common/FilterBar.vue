<template>
    <v-card class="pa-4 mb-6 border-dashed" variant="tonal">
        <v-row align="center">
            <slot />
        </v-row>
    </v-card>
</template>

<style scoped>
.border-dashed {
    border: 1px dashed rgba(var(--v-border-color), 0.2);
}
</style>
