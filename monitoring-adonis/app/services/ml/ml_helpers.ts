import { DateTime } from 'luxon'
import { DoubleExponentialSmoothing } from './double_exponential_smoothing.js'

export const WINDOW_SIZE = 10
export const FEATURE_COUNT = 23

export interface MlSpecs {
  cpu_cores: number
  ram_total_gb: number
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
    stressCpuWeight: 0.05,
    stressMemWeight: 0.05,
    stressDiskWeight: 0.02,
    stressProcsWeight: 0.005,
    stressNetWeight: 0.02,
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
  training: {
    maxConcurrent: 1, // Only one worker at a time to save CPU
    throttleDelayMs: 50, // Delay (in ms) between epochs to lower average CPU usage
    cpuPercentLimit: 30, // Targeted maximum CPU usage (30%)
    retrainIntervalHours: 24, // Normal
    retrainIntervalHoursMedium: 8, // Medium anomaly (>0.5)
    retrainIntervalHoursHigh: 2, // High anomaly (>0.8)
  },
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
        day_of_week: d.getDay(),
      }
    }

    const val = Number(m.value)
    const type = m.metric_type?.toLowerCase()
    if (type === 'cpu') grouped[timeKey].cpu = val
    else if (type === 'memory') grouped[timeKey].memory = val
    else if (type === 'disk') {
      grouped[timeKey].disk = (grouped[timeKey].disk || 0) + val
    } else if (type === 'process_stats') {
      grouped[timeKey].processes = val
      grouped[timeKey].max_cpu_proc = m.metadata?.max_cpu || 0
      grouped[timeKey].max_mem_proc = m.metadata?.max_mem || 0
    } else if (type === 'network_in') {
      grouped[timeKey].net_in = (grouped[timeKey].net_in || 0) + val
    } else if (type === 'network_out') {
      grouped[timeKey].net_out = (grouped[timeKey].net_out || 0) + val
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
    const disk = g.disk || mlConfig.defaults.disk
    const procs = g.processes || mlConfig.defaults.procs
    const max_cp = g.max_cpu_proc || mlConfig.defaults.maxCpuProc
    const max_mp = g.max_mem_proc || mlConfig.defaults.maxMemProc
    const net_in = g.net_in || mlConfig.defaults.networkIn
    const net_out = g.net_out || mlConfig.defaults.networkOut

    const cpu_lag_1 = i > 0 ? sortedVals[i - 1].cpu || cpu : cpu
    const cpu_lag_2 = i > 1 ? sortedVals[i - 2].cpu || cpu_lag_1 : cpu_lag_1
    const mem_lag_1 = i > 0 ? sortedVals[i - 1].memory || memory : memory
    const mem_lag_2 = i > 1 ? sortedVals[i - 2].memory || mem_lag_1 : mem_lag_1

    cpuTS.update(cpu)
    memTS.update(memory)
    netInTS.update(net_in)
    netOutTS.update(net_out)

    let forecast_cpu = cpu
    let forecast_mem = memory
    let forecast_net_in = net_in
    let forecast_net_out = net_out

    if (i >= mlConfig.data.minHistoryForForecast) {
      forecast_cpu = Math.max(0, Math.min(100, cpuTS.predict(mlConfig.smoothing.forecastSteps)))
      forecast_mem = Math.max(0, Math.min(100, memTS.predict(mlConfig.smoothing.forecastSteps)))
      forecast_net_in = Math.max(0, netInTS.predict(mlConfig.smoothing.forecastSteps))
      forecast_net_out = Math.max(0, netOutTS.predict(mlConfig.smoothing.forecastSteps))
    }

    const cpu_diff = cpu - forecast_cpu
    const hour_rad = (2 * Math.PI * g.hour) / 24
    const day_rad = (2 * Math.PI * g.day_of_week) / 7
    const hour_sin = Math.sin(hour_rad)
    const hour_cos = Math.cos(hour_rad)

    const free_cpu = Math.max(100 - cpu, 0)
    const cpu_per_user = Math.max(
      mlConfig.capacity.cpuPerUserMultiplier * (mlConfig.capacity.baseCpuCores / specs.cpu_cores),
      mlConfig.capacity.minCpuPerUser
    )

    const free_ram_gb = Math.max(specs.ram_total_gb * (1 - memory / 100), 0)
    const ram_per_user_gb = mlConfig.capacity.ramPerUserGb

    const capacity_from_cpu = Math.floor(free_cpu / cpu_per_user)
    const capacity_from_ram = Math.floor(free_ram_gb / ram_per_user_gb)
    const capacity = Math.min(capacity_from_cpu, capacity_from_ram)

    const base_life = mlConfig.longevity.baseLifeDays * 24
    let penalty_multiplier = 1.0
    if (
      forecast_cpu > mlConfig.longevity.criticalCpuThreshold ||
      forecast_mem > mlConfig.longevity.criticalMemThreshold ||
      disk > mlConfig.longevity.criticalDiskThreshold
    ) {
      const excess_cpu = Math.max(0, forecast_cpu - mlConfig.longevity.criticalCpuThreshold)
      const excess_mem = Math.max(0, forecast_mem - mlConfig.longevity.criticalMemThreshold)
      penalty_multiplier = Math.pow(
        mlConfig.longevity.penaltyBase,
        Math.max(excess_cpu, excess_mem)
      )
    }

    const stress =
      1 +
      forecast_cpu * mlConfig.longevity.stressCpuWeight +
      forecast_mem * mlConfig.longevity.stressMemWeight +
      disk * mlConfig.longevity.stressDiskWeight +
      procs * mlConfig.longevity.stressProcsWeight +
      ((net_in + net_out) / mlConfig.defaults.netDivisor) * mlConfig.longevity.stressNetWeight
    let hours_to_failure = base_life / stress / penalty_multiplier

    results.push({
      ...g,
      cpu,
      memory,
      disk,
      procs,
      max_cp: max_cp,
      max_mp: max_mp,
      net_in,
      net_out,
      forecast_cpu,
      forecast_mem,
      forecast_net_in,
      forecast_net_out,
      cpu_lag_1,
      cpu_lag_2,
      mem_lag_1,
      mem_lag_2,
      cpu_diff,
      hour_sin,
      hour_cos,
      capacity,
      day_of_week_sin: Math.sin(day_rad),
      day_of_week_cos: Math.cos(day_rad),
      hours_to_failure: Math.max(hours_to_failure, 0),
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
        d.max_cp,
        d.max_mp,
        d.net_in,
        d.net_out,
        d.forecast_cpu,
        d.forecast_mem,
        d.forecast_net_in,
        d.forecast_net_out,
        d.cpu_lag_1,
        d.cpu_lag_2,
        d.mem_lag_1,
        d.mem_lag_2,
        d.cpu_diff,
        d.hour_sin,
        d.hour_cos,
        d.day_of_week_sin || 0,
        d.day_of_week_cos || 0,
        specs.cpu_cores || 4,
        specs.ram_total_gb || 8,
      ])
    )
    targets.push([data[i + windowSize - 1].hours_to_failure])
  }
  return { sequences, targets }
}
