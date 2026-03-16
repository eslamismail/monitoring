import { DateTime } from 'luxon'
import { DoubleExponentialSmoothing } from './double_exponential_smoothing.js'
import { MetricType } from '../../enums/metric_type.js'

export const WINDOW_SIZE = 24

export interface MlSpecs {
  cpu_cores: number
  ram_total_gb: number
  storage_total_gb: number
}

export interface MetricHistory {
  collected_at: any // Normalized to millis or ISO for worker safety
  metric_type: string
  value: number
  metadata: any
}

export const mlConfig = {
  smoothing: {
    alpha: 0.6,
    beta: 0.4,
    forecastSteps: 2,
  },
  data: {
    historyDays: 30,
    minHistoryForForecast: 5,
    minHistoryForTraining: 120, // يعني ساعتين من البيانات لو التجميع كل دقيقة
    rollingAvgWindow: 5,
  },
  defaults: {
    cpu: 10,
    memory: 20,
    disk: 50,
    procs: 50,
    maxCpuProc: 5,
    maxMemProc: 100,
    networkIn: 0,
    networkOut: 0,
    netDivisor: 1024 * 1024,
  },
  capacity: {
    cpuPerUserMultiplier: 0.5,
    ramPerUserGb: 0.5,
    baseCpuCores: 4,
    minCpuPerUser: 0.1,
    absoluteMaxUsers: 500,
  },
  longevity: {
    baseLifeYears: 3,
    baseLifeDays: 365 * 3,
    criticalCpuThreshold: 85,
    criticalMemThreshold: 85,
    criticalDiskThreshold: 95,
    criticalNetThreshold: 100,
    penaltyBase: 1.5,
    stressCpuWeight: 0.005,
    stressMemWeight: 0.005,
    stressDiskWeight: 0.001,
    stressProcsWeight: 0.0005,
    stressNetWeight: 0.001,
  },
  xgboost: {
    objective: 'reg:linear',
    maxDepth: 6,
    eta: 0.1,
    subsample: 0.5,
    iterations: 100,
  },
  status: {
    criticalHours: 72,
    warningHours: 168,
    criticalCpuValue: 95,
    warningCpuValue: 85,
  },
  solutions: {
    cpuHigh: 80,
    memHigh: 80,
    diskHigh: 90,
    procCountHigh: 500,
    maxCpuProcHigh: 50,
  },
  validation: {
    threshold: 0.15,
  },
}

/**
 * Filters out obvious outliers and garbage data that can ruin model training.
 */
export function sanitizeMetric(m: MetricHistory): boolean {
  const val = Number(m.value)
  if (isNaN(val)) return false

  // 1. القواعد الصارمة (Hard Limits)
  if (['cpu', 'memory', 'disk'].includes(m.metric_type)) {
    if (val < 0 || val > 100) return false
  }

  // 2. التعامل مع الـ Network Spikes (الأهم في حالتك)
  if (['network_in', 'network_out'].includes(m.metric_type)) {
    // تجاهل الكروت المطفية
    if (m.metadata?.status === 'down') return false

    // إذا كانت القيمة ضخمة جداً فجأة (أكبر من 2GB/s مثلاً) قد تكون خطأ في القراءة
    // سنستخدم حد 2048MB كحد أقصى منطقي
    if (val < 0 || val > 2048 * 1024 * 1024) return false
  }

  // 3. فحص الـ Metadata (تحسين الـ Quality)
  if (m.metric_type === 'process_stats' && (!m.metadata || val === 0)) {
    return false
  }

  return true
}

/**
 * Normalizes metric values (like disk and memory) to percentages using metadata.
 */
export function normalizeMetricValue(type: string | number, value: number, metadata?: any): number {
  if (!metadata) return value

  // Handle Disk
  if (type === MetricType.DISK || type === 'disk') {
    if (metadata.effective_percentage !== undefined) {
      return Number(metadata.effective_percentage)
    }
    if (metadata.used_kb && metadata.total_kb && Number(metadata.total_kb) > 0) {
      return (Number(metadata.used_kb) / Number(metadata.total_kb)) * 100
    }
  }

  // Handle Memory
  if (type === MetricType.MEMORY || type === 'memory') {
    if (metadata.effective_percentage !== undefined) {
      return Number(metadata.effective_percentage)
    }
    if (metadata.used_blocks && metadata.total_blocks && Number(metadata.total_blocks) > 0) {
      return (Number(metadata.used_blocks) / Number(metadata.total_blocks)) * 100
    }
  }

  return value
}

export function processMetrics(rawMetrics: MetricHistory[], specs: MlSpecs) {
  const rollingWindow = mlConfig.data.rollingAvgWindow
  const grouped: Record<string, any> = {}

  for (const m of rawMetrics) {
    const millis =
      typeof m.collected_at === 'number'
        ? m.collected_at
        : DateTime.fromISO(m.collected_at).toMillis()
    const d = new Date(millis)
    const timeKey = Math.floor(millis / 300000).toString() // 5m intervals
    if (!grouped[timeKey]) {
      grouped[timeKey] = {
        timestamp: millis,
        hour: d.getHours(),
        dayOfWeek: d.getDay(),
      }
    }

    const val = Number(m.value)
    const type = m.metric_type
    if (type === 'cpu') grouped[timeKey].cpu = val
    else if (type === 'memory') grouped[timeKey].memory = val
    else if (type === 'disk') {
      grouped[timeKey].disk = (grouped[timeKey].disk || 0) + val
      grouped[timeKey].diskCount = (grouped[timeKey].diskCount || 0) + 1
    } else if (type === 'process_stats') {
      grouped[timeKey].processes = val
      grouped[timeKey].maxCpuProc = m.metadata?.max_cpu || 0
      grouped[timeKey].maxMemProc = m.metadata?.max_mem || 0
    } else if (type === 'network_in') {
      grouped[timeKey].netInSum = (grouped[timeKey].netInSum || 0) + val
      grouped[timeKey].netInCount = (grouped[timeKey].netInCount || 0) + 1
      grouped[timeKey].netIn = grouped[timeKey].netInSum / grouped[timeKey].netInCount
    } else if (type === 'network_out') {
      grouped[timeKey].netOutSum = (grouped[timeKey].netOutSum || 0) + val
      grouped[timeKey].netOutCount = (grouped[timeKey].netOutCount || 0) + 1
      grouped[timeKey].netOut = grouped[timeKey].netOutSum / grouped[timeKey].netOutCount
    }
  }

  let sortedVals = Object.values(grouped).sort((a, b) => a.timestamp - b.timestamp)

  // Apply Rolling Average Smoothing
  if (sortedVals.length >= rollingWindow) {
    sortedVals = sortedVals.map((val, i, arr) => {
      if (i < rollingWindow - 1) return val
      const window = arr.slice(i - rollingWindow + 1, i + 1)
      return {
        ...val,
        cpu: window.reduce((a, b: any) => a + (b.cpu || mlConfig.defaults.cpu), 0) / rollingWindow,
        memory:
          window.reduce((a, b: any) => a + (b.memory || mlConfig.defaults.memory), 0) /
          rollingWindow,
      }
    })
  }

  const results: any[] = []
  const cpuTS = new DoubleExponentialSmoothing()
  const memTS = new DoubleExponentialSmoothing()
  const netInTS = new DoubleExponentialSmoothing()
  const netOutTS = new DoubleExponentialSmoothing()

  for (let i = 0; i < sortedVals.length; i++) {
    const g = sortedVals[i]
    const cpu = g.cpu || mlConfig.defaults.cpu
    const memory = g.memory || mlConfig.defaults.memory
    const disk =
      g.diskCount > 1
        ? (g.disk || mlConfig.defaults.disk) / g.diskCount
        : g.disk || mlConfig.defaults.disk
    const procs = g.processes || mlConfig.defaults.procs
    const maxCP = g.maxCpuProc || mlConfig.defaults.maxCpuProc
    const maxMP = g.maxMemProc || mlConfig.defaults.maxMemProc
    const divisor = mlConfig.defaults.netDivisor || 1048576
    const netIn = (g.netIn || mlConfig.defaults.networkIn) / divisor
    const netOut = (g.netOut || mlConfig.defaults.networkOut) / divisor

    const cpuLag1 = i > 0 ? sortedVals[i - 1].cpu || cpu : cpu
    const cpuLag2 = i > 1 ? sortedVals[i - 2].cpu || cpuLag1 : cpuLag1
    const memLag1 = i > 0 ? sortedVals[i - 1].memory || memory : memory
    const memLag2 = i > 1 ? sortedVals[i - 2].memory || memLag1 : memLag1

    cpuTS.update(cpu)
    memTS.update(memory)
    netInTS.update(netIn)
    netOutTS.update(netOut)

    let forecastCpu = cpu
    let forecastMem = memory
    let forecastNetIn = netIn
    let forecastNetOut = netOut

    if (i >= mlConfig.data.minHistoryForForecast) {
      forecastCpu = Math.max(0, Math.min(100, cpuTS.predict(mlConfig.smoothing.forecastSteps)))
      forecastMem = Math.max(0, Math.min(100, memTS.predict(mlConfig.smoothing.forecastSteps)))
      forecastNetIn = Math.max(0, netInTS.predict(mlConfig.smoothing.forecastSteps))
      forecastNetOut = Math.max(0, netOutTS.predict(mlConfig.smoothing.forecastSteps))
    }

    const cpuDiff = cpu - forecastCpu
    const hourRad = (2 * Math.PI * g.hour) / 24
    const dayRad = (2 * Math.PI * g.dayOfWeek) / 7
    const hourSin = Math.sin(hourRad)
    const hourCos = Math.cos(hourRad)

    const freeCpu = Math.max(100 - cpu, 0)
    const cpuPerUser = Math.max(
      mlConfig.capacity.cpuPerUserMultiplier * (mlConfig.capacity.baseCpuCores / specs.cpu_cores),
      mlConfig.capacity.minCpuPerUser
    )
 
    const freeRamGb = Math.max(specs.ram_total_gb * (1 - memory / 100), 0)
    const ramPerUserGb = mlConfig.capacity.ramPerUserGb

    const capacityFromCpu = Math.floor(freeCpu / cpuPerUser)
    const capacityFromRam = Math.floor(freeRamGb / ramPerUserGb)
    const capacity = Math.min(capacityFromCpu, capacityFromRam)

    const baseLife = mlConfig.longevity.baseLifeDays * 24
    let penaltyMultiplier = 1.0
    if (
      forecastCpu > mlConfig.longevity.criticalCpuThreshold ||
      forecastMem > mlConfig.longevity.criticalMemThreshold ||
      disk > mlConfig.longevity.criticalDiskThreshold
    ) {
      const excessCpu = Math.max(0, forecastCpu - mlConfig.longevity.criticalCpuThreshold)
      const excessMem = Math.max(0, forecastMem - mlConfig.longevity.criticalMemThreshold)
      penaltyMultiplier = Math.pow(mlConfig.longevity.penaltyBase, Math.max(excessCpu, excessMem))
    }

    const stress =
      1 +
      forecastCpu * mlConfig.longevity.stressCpuWeight +
      forecastMem * mlConfig.longevity.stressMemWeight +
      disk * mlConfig.longevity.stressDiskWeight +
      procs * mlConfig.longevity.stressProcsWeight +
      (netIn + netOut) * mlConfig.longevity.stressNetWeight
    let hoursToFailure = baseLife / stress / penaltyMultiplier

    results.push({
      ...g,
      cpu,
      memory,
      disk,
      procs,
      maxCP,
      maxMP,
      netIn,
      netOut,
      forecastCpu,
      forecastMem,
      forecastNetIn,
      forecastNetOut,
      cpuLag1,
      cpuLag2,
      memLag1,
      memLag2,
      cpuDiff,
      hourSin,
      hourCos,
      capacity,
      dayOfWeekSin: Math.sin(dayRad),
      dayOfWeekCos: Math.cos(dayRad),
      cpu_cores: specs.cpu_cores,
      ram_total_gb: specs.ram_total_gb,
      storage_total_gb: specs.storage_total_gb,
      hoursToFailure: Math.max(hoursToFailure, 0),
    })
  }
  return results
}

export function createSequences(data: any[], windowSize: number, specs: MlSpecs) {
  const sequences = []
  const targets = []
  for (let i = 0; i <= data.length - windowSize; i++) {
    const window = data.slice(i, i + windowSize)
    sequences.push(
      window.map((d: any) => [
        d.cpu,
        d.memory,
        d.disk,
        d.procs,
        d.maxCP,
        d.maxMP,
        d.netIn,
        d.netOut,
        d.forecastCpu,
        d.forecastMem,
        d.forecastNetIn,
        d.forecastNetOut,
        d.cpuLag1,
        d.cpuLag2,
        d.memLag1,
        d.memLag2,
        d.cpuDiff,
        d.hourSin,
        d.hourCos,
        d.dayOfWeekSin || 0,
        d.dayOfWeekCos || 0,
        specs.storage_total_gb || 100,
        specs.cpu_cores || 4,
        specs.ram_total_gb || 8,
      ])
    )
    targets.push([data[i + windowSize - 1].hoursToFailure])
  }
  return { sequences, targets }
}

/**
 * Dynamic Feature Count calculation helper.
 */
export function getSequenceFeatureCount(): number {
  const dummySpecs: MlSpecs = { cpu_cores: 1, ram_total_gb: 1, storage_total_gb: 1 }
  const dummyData = [
    {
      collected_at: new Date().toISOString(),
      metric_type: 'cpu',
      value: 0,
      metadata: {},
    },
  ]
  const processed = processMetrics(dummyData, dummySpecs)
  const { sequences } = createSequences(processed, 1, dummySpecs)
  return sequences[0][0].length
}

export const FEATURE_COUNT = getSequenceFeatureCount()
