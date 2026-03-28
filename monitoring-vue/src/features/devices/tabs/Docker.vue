<script setup>
import { ref, onMounted, inject, computed } from 'vue'
import axios from '@utils/axios'
import ConfirmDialog from '@base/ConfirmDialog.vue'
import { useSocket } from '@composables/useSocket'

const { device } = inject('deviceContext')
const containers = ref([])
const loading = ref(true)
const actionLoading = ref(null)
const error = ref(null)
const searchQuery = ref('')
const confirmData = ref({ show: false, action: null, container: null })

const { on, join } = useSocket()

const fetchMetrics = async () => {
  if (!device.value?.id) return
  try {
    const res = await axios.get(`/devices/${device.value.id}/docker/metrics`)
    updateContainers(res.data || [])
    error.value = null
  } catch (err) {
    error.value = err.response?.data?.message || 'Failed to fetch Docker metrics'
  } finally {
    loading.value = false
  }
}

/**
 * Update containers only if data has changed to optimize rendering
 */
const updateContainers = (newData) => {
  if (JSON.stringify(newData) !== JSON.stringify(containers.value)) {
    containers.value = newData
  }
}

/**
 * Handle instant status updates from socket
 */
const handleStatusChange = ({ containerId, status }) => {
  const container = containers.value.find(c => c.id === containerId)
  if (container) {
    container.state = status
  }
}

const filteredContainers = computed(() => {
  if (!searchQuery.value) return containers.value
  const q = searchQuery.value.toLowerCase()
  return containers.value.filter(c => 
    c.name.toLowerCase().includes(q) || 
    c.image.toLowerCase().includes(q)
  )
})

const parseStatusColor = (state) => {
  if (state === 'running') return 'text-emerald-500 bg-emerald-500/10 border-emerald-500/20'
  if (state === 'stopped' || state === 'exited') return 'text-red-500 bg-red-500/10 border-red-500/20'
  return 'text-amber-500 bg-amber-500/10 border-amber-500/20'
}

const parseStatusDot = (state) => {
  if (state === 'running') return 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]'
  if (state === 'stopped' || state === 'exited') return 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.5)]'
  return 'bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.5)]'
}

const confirmAction = (action, container) => {
  confirmData.value = { show: true, action, container }
}

const executeAction = async () => {
  const { action, container } = confirmData.value
  if (!container) return

  confirmData.value.show = false
  actionLoading.value = container.id

  // 1. Save previous state for rollback
  const previousState = container.state
  
  // 2. Optimistic Update
  const optimisticStatus = action === 'start' ? 'running' : action === 'stop' ? 'stopped' : 'restarting'
  container.state = optimisticStatus

  try {
    const res = await axios.post(`/devices/${device.value.id}/docker/${container.id}/${action}`)
    // Backend will trigger a socket broadcast to confirm the final state
  } catch (err) {
    // 3. Rollback on failure
    container.state = previousState
    error.value = `Failed to ${action} container '${container.name}': ${err.message}`
  } finally {
    actionLoading.value = null
  }
}

const formatBytes = (bytes) => {
  if (bytes === 0 || !bytes) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
}

onMounted(() => {
  fetchMetrics()
  
  // Join device room for real-time updates
  if (device.value?.id) {
    join(`device.${device.value.id}`)
    
    // Periodic full updates
    on('docker_metrics_update', (data) => {
      updateContainers(data)
    })
    
    // Instant status changes
    on('container:status_changed', handleStatusChange)
  }
})

</script>

<template>
  <div class="docker-dashboard max-w-7xl mx-auto py-2">
    <!-- Header Controls -->
    <div class="flex flex-col sm:flex-row justify-between items-center mb-6 gap-4">
      <div class="relative w-full sm:w-80">
        <input 
          v-model="searchQuery" 
          type="text" 
          placeholder="Filter containers by name or image..."
          class="w-full bg-surface-dark border border-surface-border rounded-lg pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:border-primary transition-colors text-white placeholder-gray-400"
          style="background: rgba(var(--v-theme-surface), 0.5); border: 1px solid rgba(var(--v-theme-on-surface), 0.1);"
        />
        <v-icon size="18" class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">mdi-magnify</v-icon>
      </div>
      <div class="flex items-center gap-2">
        <span v-if="loading" class="text-sm text-gray-400 animate-pulse">Syncing...</span>
        <button 
          @click="fetchMetrics" 
          class="p-2 rounded-lg bg-surface hover:bg-surface-hover transition-colors text-gray-300 border border-surface-border"
          style="border: 1px solid rgba(var(--v-theme-on-surface), 0.1);"
        >
          <v-icon size="18" :class="{'animate-spin': loading}">mdi-refresh</v-icon>
        </button>
      </div>
    </div>

    <!-- Error Banner -->
    <div v-if="error" class="mb-6 p-4 rounded-lg bg-red-500/10 border border-red-500/20 flex items-start gap-3 text-red-400">
      <v-icon size="20" class="mt-0.5">mdi-alert-circle-outline</v-icon>
      <div class="text-sm font-medium">{{ error }}</div>
    </div>

    <!-- Empty State -->
    <div v-if="!loading && containers.length === 0" class="flex flex-col items-center justify-center py-20 text-center">
      <v-icon size="64" color="rgba(255,255,255,0.1)" class="mb-4">mdi-docker</v-icon>
      <h3 class="text-lg font-medium text-white mb-2">No Containers Found</h3>
      <p class="text-sm text-gray-400 max-w-md mb-4">Docker doesn't seem to hold any containers or we couldn't fetch them via the current protocol.</p>
      
      <v-alert
        v-if="device?.connection_type === 'snmp'"
        type="info"
        variant="tonal"
        icon="mdi-information-outline"
        class="max-w-md mx-auto py-2 text-left"
        density="compact"
      >
        <div class="text-xs">
          <strong>Protocol Limitation:</strong> SNMP only allows detecting the presence of the Docker daemon. Listing individual containers requires the <strong>Local Agent</strong> or <strong>WinRM</strong>.
        </div>
      </v-alert>
    </div>

    <!-- Grid -->
    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
      <div 
        v-for="c in filteredContainers" 
        :key="c.id"
        class="container-card relative rounded-xl overflow-hidden transition-all duration-300 hover:shadow-[0_8px_24px_rgba(0,0,0,0.2)]"
        style="background: rgba(var(--v-theme-surface), 1); border: 1px solid rgba(var(--v-theme-on-surface), 0.05);"
      >
        <!-- Overlay Loader for actions -->
        <div v-if="actionLoading === c.id" class="absolute inset-0 z-10 bg-black/50 backdrop-blur-sm flex items-center justify-center text-white">
          <v-progress-circular indeterminate size="32" width="3" color="primary"></v-progress-circular>
        </div>

        <div class="p-5">
          <!-- Card Header -->
          <div class="flex justify-between items-start mb-4">
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-lg flex items-center justify-center bg-blue-500/10 border border-blue-500/20 text-blue-400">
                <v-icon size="24">mdi-docker</v-icon>
              </div>
              <div>
                <h3 class="font-bold text-white text-base truncate w-40" :title="c.name.replace(/^\//,'')">
                  {{ c.name.replace(/^\//, '') }}
                </h3>
                <p class="text-xs text-gray-500 truncate w-40" :title="c.image">{{ c.image }}</p>
              </div>
            </div>
            
            <div class="flex flex-col items-end gap-1.5">
              <span class="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider rounded-md border flex items-center gap-1.5" :class="parseStatusColor(c.state)">
                <span class="w-1.5 h-1.5 rounded-full" :class="parseStatusDot(c.state)"></span>
                {{ c.state }}
              </span>
            </div>
          </div>

          <!-- Stats Grid -->
          <div class="grid grid-cols-2 gap-3 mb-5">
            <!-- CPU Mini Chart -->
            <div class="bg-black/20 rounded-lg p-3 border border-white/5">
              <div class="text-[10px] text-gray-400 uppercase font-semibold mb-1">CPU Usage</div>
              <div class="flex items-end justify-between">
                <span class="text-lg font-bold text-white">{{ c.cpu_percent !== null ? c.cpu_percent + '%' : '--' }}</span>
                <v-icon size="16" class="text-emerald-400 mb-1" v-if="c.cpu_percent !== null && c.cpu_percent < 50">mdi-trending-up</v-icon>
                <v-icon size="16" class="text-red-400 mb-1" v-else-if="c.cpu_percent !== null && c.cpu_percent >= 50">mdi-fire</v-icon>
              </div>
              <div class="w-full bg-white/10 h-1 mt-2 rounded-full overflow-hidden">
                <div class="h-full bg-emerald-500 transition-all duration-500" :style="{ width: `${Math.min(c.cpu_percent||0, 100)}%` }"></div>
              </div>
            </div>

            <!-- Memory Mini Chart -->
            <div class="bg-black/20 rounded-lg p-3 border border-white/5">
              <div class="text-[10px] text-gray-400 uppercase font-semibold mb-1">Memory</div>
              <div class="flex items-end justify-between">
                <span class="text-lg font-bold text-white">{{ c.memory_percent !== null ? c.memory_percent + '%' : '--' }}</span>
              </div>
              <div class="w-full bg-white/10 h-1 mt-2 rounded-full overflow-hidden">
                <div class="h-full bg-blue-500 transition-all duration-500" :style="{ width: `${Math.min(c.memory_percent||0, 100)}%` }"></div>
              </div>
              <div class="text-[9px] text-gray-500 mt-1 truncate">{{ c.memory_usage || 'Unknown' }}</div>
            </div>
          </div>

          <!-- Network Stats Footer -->
          <div class="flex items-center justify-between mt-auto mb-4 border-t border-white/5 pt-3">
            <div class="flex items-center gap-1.5 text-xs text-gray-400">
              <v-icon size="14" class="text-emerald-500">mdi-arrow-down-thick</v-icon>
              <span>{{ formatBytes(c.network_rx) }}</span>
            </div>
            <div class="flex items-center gap-1.5 text-xs text-gray-400">
              <v-icon size="14" class="text-blue-500">mdi-arrow-up-thick</v-icon>
              <span>{{ formatBytes(c.network_tx) }}</span>
            </div>
            <div class="text-[10px] text-gray-500 truncate max-w-[80px]" :title="c.id">{{ c.id.substring(0,8) }}</div>
          </div>

          <!-- Quick Actions -->
          <div class="grid grid-cols-3 gap-2">
            <button 
              @click="confirmAction('start', c)"
              :disabled="c.state === 'running'"
              class="py-1.5 rounded text-xs font-semibold flex items-center justify-center gap-1 transition-colors disabled:opacity-30 disabled:cursor-not-allowed text-emerald-400 bg-emerald-400/10 hover:bg-emerald-400/20"
            >
              <v-icon size="14">mdi-play</v-icon> Start
            </button>
            <button 
              @click="confirmAction('stop', c)"
              :disabled="c.state !== 'running'"
               class="py-1.5 rounded text-xs font-semibold flex items-center justify-center gap-1 transition-colors disabled:opacity-30 disabled:cursor-not-allowed text-red-400 bg-red-400/10 hover:bg-red-400/20"
            >
              <v-icon size="14">mdi-stop</v-icon> Stop
            </button>
            <button 
              @click="confirmAction('restart', c)"
              class="py-1.5 rounded text-xs font-semibold flex items-center justify-center gap-1 transition-colors text-amber-400 bg-amber-400/10 hover:bg-amber-400/20"
            >
              <v-icon size="14">mdi-restart</v-icon> Restart
            </button>
          </div>
          
        </div>
      </div>
    </div>
    
    <!-- Confirm Dialog -->
    <ConfirmDialog
      v-model="confirmData.show"
      :title="`${confirmData.action} Container?`"
      :message="`Are you sure you want to ${confirmData.action} the container '${confirmData.container?.name}'?`"
      :confirm-text="confirmData.action"
      :confirm-color="confirmData.action === 'stop' ? 'error' : (confirmData.action === 'restart' ? 'warning' : 'success')"
      @confirm="executeAction"
    />
  </div>
</template>

<style scoped>
.container-card {
  backdrop-filter: blur(10px);
}
</style>
