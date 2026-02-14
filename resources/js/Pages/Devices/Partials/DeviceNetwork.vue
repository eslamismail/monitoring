<script setup>
import { ref, computed, watch } from "vue";

const props = defineProps({
    networkMetrics: {
        type: Object,
        default: () => ({}),
    },
});

const lastUpdate = ref(Date.now());
const previousMetrics = ref({});
const bandwidths = ref({});

// Human readable traffic format
const formatTraffic = (bytesPerSecond) => {
    if (bytesPerSecond === undefined || bytesPerSecond === null) return "0 bps";

    // Convert to bits per second
    const bits = bytesPerSecond * 8;

    if (bits >= 1000000000) return (bits / 1000000000).toFixed(2) + " Gbps";
    if (bits >= 1000000) return (bits / 1000000).toFixed(2) + " Mbps";
    if (bits >= 1000) return (bits / 1000).toFixed(2) + " Kbps";
    return bits.toFixed(0) + " bps";
};

// Calculate bandwidth when metrics change
watch(
    () => props.networkMetrics,
    (newMetrics) => {
        const now = Date.now();
        const timeDiff = (now - lastUpdate.value) / 1000; // seconds

        if (timeDiff <= 0) return;

        const newBandwidths = { ...bandwidths.value };

        Object.entries(newMetrics).forEach(([ifaceName, stats]) => {
            const prev = previousMetrics.value[ifaceName];

            if (prev) {
                // Handle counter wraps (SNMP octets are 32-bit or 64-bit)
                // 32-bit wrap is at ~4.29 billion. 64-bit is effectively infinite for now.
                // Simple check for counter reset/wrap: if current < prev

                const calculateRate = (current, previous) => {
                    let diff = current - previous;
                    if (diff < 0) {
                        // Very basic 32-bit wrap handling: diff = (4294967295 - previous) + current
                        // Most modern servers use 64-bit counters (ifHCInOctets), but standard MIB-2 is 32-bit
                        diff = 4294967295 - previous + current;
                    }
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

const interfaces = computed(() => {
    return Object.keys(props.networkMetrics).sort();
});

const getStatusColor = (status) => {
    return status === "up" ? "success" : "error";
};
</script>

<template>
    <v-card variant="outlined" class="mt-4">
        <v-table density="comfortable">
            <thead>
                <tr>
                    <th class="text-left">Interface</th>
                    <th class="text-center">Status</th>
                    <th class="text-right">Incoming (RX)</th>
                    <th class="text-right">Outgoing (TX)</th>
                </tr>
            </thead>
            <tbody>
                <tr v-if="interfaces.length === 0">
                    <td
                        colspan="4"
                        class="text-center py-4 text-medium-emphasis"
                    >
                        No network interfaces detected
                    </td>
                </tr>
                <tr v-for="iface in interfaces" :key="iface">
                    <td class="font-weight-medium">
                        <v-icon start size="18" color="primary">mdi-lan</v-icon>
                        {{ iface }}
                    </td>
                    <td class="text-center">
                        <v-chip
                            :color="
                                getStatusColor(
                                    networkMetrics[iface].in?.metadata?.status,
                                )
                            "
                            size="x-small"
                            variant="flat"
                        >
                            {{
                                networkMetrics[iface].in?.metadata?.status ||
                                "unknown"
                            }}
                        </v-chip>
                    </td>
                    <td class="text-right">
                        <div class="d-flex flex-column align-end">
                            <span class="text-body-2 font-weight-bold ml-1">
                                {{ formatTraffic(bandwidths[iface]?.in) }}
                            </span>
                            <span class="text-caption text-medium-emphasis">
                                Total:
                                {{
                                    (
                                        networkMetrics[iface].in?.value /
                                        (1024 * 1024)
                                    ).toFixed(1)
                                }}
                                MB
                            </span>
                        </div>
                    </td>
                    <td class="text-right">
                        <div class="d-flex flex-column align-end">
                            <span class="text-body-2 font-weight-bold ml-1">
                                {{ formatTraffic(bandwidths[iface]?.out) }}
                            </span>
                            <span class="text-caption text-medium-emphasis">
                                Total:
                                {{
                                    (
                                        networkMetrics[iface].out?.value /
                                        (1024 * 1024)
                                    ).toFixed(1)
                                }}
                                MB
                            </span>
                        </div>
                    </td>
                </tr>
            </tbody>
        </v-table>
        <v-card-text class="py-2 bg-grey-darken-4 text-caption text-center">
            <v-icon start size="14">mdi-information-outline</v-icon>
            Bandwidth rates are calculated based on consecutive polls.
        </v-card-text>
    </v-card>
</template>

<style scoped>
.v-table th {
    font-weight: 600 !important;
    text-transform: uppercase;
    font-size: 0.75rem;
    letter-spacing: 0.05em;
}
</style>
