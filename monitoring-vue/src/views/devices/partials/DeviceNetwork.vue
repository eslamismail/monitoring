<script setup>
import { ref, computed, watch } from "vue";

const props = defineProps({
    networkMetrics: { type: Object, default: () => ({}) },
});

const lastUpdate = ref(Date.now());
const previousMetrics = ref({});
const bandwidths = ref({});

const formatTraffic = (bytesPerSecond) => {
    if (!bytesPerSecond) return "0 bps";
    const bits = bytesPerSecond * 8;
    if (bits >= 1000000000) return (bits / 1000000000).toFixed(2) + " Gbps";
    if (bits >= 1000000) return (bits / 1000000).toFixed(2) + " Mbps";
    if (bits >= 1000) return (bits / 1000).toFixed(2) + " Kbps";
    return bits.toFixed(0) + " bps";
};

watch(
    () => props.networkMetrics,
    (newMetrics) => {
        const now = Date.now();
        const timeDiff = (now - lastUpdate.value) / 1000;
        if (timeDiff <= 0) return;

        const newBandwidths = { ...bandwidths.value };
        Object.entries(newMetrics).forEach(([ifaceName, stats]) => {
            const prev = previousMetrics.value[ifaceName];
            if (prev) {
                const calculateRate = (current, previous) => {
                    let diff = current - previous;
                    if (diff < 0) diff = 4294967295 - previous + current;
                    return diff / timeDiff;
                };
                if (!newBandwidths[ifaceName]) newBandwidths[ifaceName] = {};
                newBandwidths[ifaceName].in = calculateRate(
                    stats.in?.value,
                    prev.in?.value,
                );
                newBandwidths[ifaceName].out = calculateRate(
                    stats.out?.value,
                    prev.out?.value,
                );
            }
        });

        bandwidths.value = newBandwidths;
        previousMetrics.value = JSON.parse(JSON.stringify(newMetrics));
        lastUpdate.value = now;
    },
    { deep: true },
);

const interfaces = computed(() => Object.keys(props.networkMetrics).sort());
</script>

<template>
    <v-card variant="outlined" class="mt-4">
        <v-table density="comfortable">
            <thead>
                <tr>
                    <th>Interface</th>
                    <th class="text-center">Status</th>
                    <th class="text-right">Incoming (RX)</th>
                    <th class="text-right">Outgoing (TX)</th>
                </tr>
            </thead>
            <tbody>
                <tr v-if="interfaces.length === 0">
                    <td colspan="4" class="text-center py-4">
                        No interfaces detected
                    </td>
                </tr>
                <tr v-for="iface in interfaces" :key="iface">
                    <td class="font-weight-medium">
                        <v-icon start color="primary">mdi-lan</v-icon
                        >{{ iface }}
                    </td>
                    <td class="text-center">
                        <v-chip
                            :color="
                                networkMetrics[iface].in?.metadata?.status ===
                                'up'
                                    ? 'success'
                                    : 'error'
                            "
                            size="x-small"
                        >
                            {{
                                networkMetrics[iface].in?.metadata?.status ||
                                "unknown"
                            }}
                        </v-chip>
                    </td>
                    <td class="text-right">
                        <div class="d-flex flex-column align-end">
                            <span class="text-body-2 font-weight-bold">{{
                                formatTraffic(bandwidths[iface]?.in)
                            }}</span>
                            <span class="text-caption text-medium-emphasis"
                                >Total:
                                {{
                                    (
                                        networkMetrics[iface].in?.value /
                                        (1024 * 1024)
                                    ).toFixed(1)
                                }}
                                MB</span
                            >
                        </div>
                    </td>
                    <td class="text-right">
                        <div class="d-flex flex-column align-end">
                            <span class="text-body-2 font-weight-bold">{{
                                formatTraffic(bandwidths[iface]?.out)
                            }}</span>
                            <span class="text-caption text-medium-emphasis"
                                >Total:
                                {{
                                    (
                                        networkMetrics[iface].out?.value /
                                        (1024 * 1024)
                                    ).toFixed(1)
                                }}
                                MB</span
                            >
                        </div>
                    </td>
                </tr>
            </tbody>
        </v-table>
    </v-card>
</template>
