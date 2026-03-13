// HMR Kick
import { DateTime } from 'luxon'
import { inject } from '@adonisjs/core'
import Device from '#models/device'
import ProtocolResolver from '#services/protocol_resolver'
import MetricCollectorService from '#services/metric_collector_service'
import MlPredictionService from '#services/ml_prediction_service'
import BroadcastService from '#services/broadcast_service'
import db from '@adonisjs/lucid/services/db'
import Metric from '#models/metric'
import Incident from '#models/incident'
import Setting from '#models/setting'
import DeviceGroup from '#models/device_group'
import HeavyLoggingService from '#services/heavy_logging_service'
import { formatPaginatedResponse } from '#helpers/pagination_helper'

@inject()
export default class DevicesService {
  constructor(
    private protocol: ProtocolResolver,
    private collectorService: MetricCollectorService,
    private mlPredictionService: MlPredictionService,
    private broadcast: BroadcastService,
    private heavyLogging: HeavyLoggingService
  ) {}

  /**
   * List devices with optional filtering and pagination, scoped to user.
   */
  async index(userId: number, query: any = {}) {
    const page = query.page || 1
    const limit = query.limit || 15

    const qb = Device.query()
      .where('user_id', userId)
      .select('*')
      .select(
        db
          .from('incidents')
          .select('id')
          .whereRaw('device_id = devices.id')
          .andWhere((q) => {
            q.where('message', 'like', '%validation failed%').orWhere(
              'message',
              'like',
              '%anomaly detected%'
            )
          })
          .orderBy('triggered_at', 'desc')
          .limit(1)
          .as('latest_forensic_id')
      )
      .preload('group')
      .preload('spec')
      .withCount('alerts', (q) => q.where('is_active', true).as('active_alerts_count'))

    if (query.search) {
      qb.where((q) => {
        q.where('name', 'like', `%${query.search}%`)
          .orWhere('ip_address', 'like', `%${query.search}%`)
          .orWhere('hostname', 'like', `%${query.search}%`)
      })
    }

    if (query.status) {
      qb.where('status', query.status)
    }

    if (query.group) {
      qb.where('device_group_id', query.group)
    }

    const result = await qb.orderBy('name', 'asc').paginate(page, limit)

    // Fetch latest uptime for these devices
    const deviceIds = result.map((d) => d.id)
    if (deviceIds.length > 0) {
      const uptimes = await Metric.query()
        .whereIn('id', (q) => {
          q.from('metrics')
            .select(db.raw('MAX(id)'))
            .whereIn('device_id', deviceIds)
            .where('metric_type', 'uptime')
            .groupBy('device_id')
        })
        .select('device_id', 'value', 'collected_at')

      const uptimeMap: Record<number, any> = {}
      for (const m of uptimes) {
        uptimeMap[m.deviceId] = {
          value: Number(m.value),
          collected_at: m.collectedAt.toISO(),
        }
      }

      for (const device of result) {
        device.$extras.uptime = uptimeMap[device.id] || null
      }
    }

    // Map result to JSON to include extras and follow naming strategy
    const serialized = result.serialize()
    serialized.data = serialized.data.map((d: any, index: number) => {
      const original = result[index]
      return {
        ...d,
        uptime: original.$extras.uptime || null,
        latest_forensic_id: original.$extras.latest_forensic_id || null,
      }
    })

    return serialized
  }

  /**
   * Get batch AI predictions for all active devices of a user.
   */
  async getAllAiPredictions(userId: number) {
    const devices = await Device.query().where('user_id', userId).preload('group').preload('spec')

    const results = []

    // Fetch AI train interval from settings
    const aiIntervalSetting = await Setting.findBy('key', 'ai_train_interval')
    const aiTrainInterval = aiIntervalSetting
      ? Number.parseInt(aiIntervalSetting.value || '24')
      : 24

    for (const device of devices) {
      const latestMetrics = await this.getLatestMetrics(device)

      // Prevent running prediction purely if no metrics ever collected
      if (Object.keys(latestMetrics).length === 0) continue

      let aiPrediction = null
      try {
        const fifteenMinutesAgo = DateTime.now().minus({ minutes: 15 })
        const hasRequiredFields =
          device.latestPrediction &&
          device.latestPrediction.data_start_date &&
          device.latestPrediction.data_end_date
        const isFresh =
          device.lastPredictedAt && device.lastPredictedAt > fifteenMinutesAgo && hasRequiredFields

        if (isFresh && device.latestPrediction) {
          aiPrediction = device.latestPrediction
        } else {
          aiPrediction = await this.mlPredictionService.predictForDevice(device, latestMetrics)
        }
      } catch (err) {
        console.error(`Failed to get AI prediction for device ${device.id}`, err)
      }

      // Calculate next training time
      const nextTrainAt = device.lastTrainedAt
        ? device.lastTrainedAt.plus({ hours: aiTrainInterval })
        : DateTime.now()

      results.push({
        id: device.id,
        name: device.name,
        ip_address: device.ipAddress,
        status: device.status,
        device_group: device.group?.name || 'Unassigned',
        spec: device.spec
          ? {
              os_name: device.spec.osName,
              os_version: device.spec.osVersion,
              cpu_cores: device.spec.cpuCores,
              ram_total_gb: device.spec.ramTotalGb,
              storage_total_gb: device.spec.storageTotalGb,
            }
          : null,
        metrics: {
          cpu: latestMetrics.cpu?.value ? Number(latestMetrics.cpu.value).toFixed(2) : 0,
          memory: latestMetrics.memory?.value ? Number(latestMetrics.memory.value).toFixed(2) : 0,
        },
        prediction: aiPrediction,
        last_trained_at: device.lastTrainedAt,
        next_train_at: nextTrainAt.toISO(),
        created_at: device.createdAt,
      })
    }

    // Sort so most critical servers appear at the top
    return results.sort((a, b) => {
      const aHours = a.prediction?.predicted_hours ?? Number.MAX_SAFE_INTEGER
      const bHours = b.prediction?.predicted_hours ?? Number.MAX_SAFE_INTEGER
      return aHours - bHours
    })
  }

  async show(id: number, userId: number) {
    const device = await Device.query()
      .where('id', id)
      .where('user_id', userId) // Added userId filter
      .preload('group')
      .preload('alerts')
      .preload('customOids')
      .preload('spec')
      .firstOrFail()
    return device
  }

  async getShowData(id: number, userId: number) {
    const device = await this.show(id, userId) // Pass userId to show
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000)

    const rawMetrics = await Metric.query()
      .where('device_id', id)
      .where('collected_at', '>=', oneDayAgo)
      .orderBy('collected_at', 'asc')

    // Group by metric_type
    const metrics: Record<string, any[]> = {}
    for (const m of rawMetrics) {
      if (!metrics[m.metricType]) metrics[m.metricType] = []
      metrics[m.metricType].push({
        value: Number(m.value),
        collected_at: m.collectedAt.toMillis(),
        identifier: m.identifier,
      })
    }

    const latestMetrics = await this.getLatestMetrics(device)
    const incidents = await Incident.query()
      .where('device_id', id)
      .preload('alert')
      .orderBy('triggered_at', 'desc')
      .limit(10)

    // Trigger background collection
    this.collectorService.collectForDevice(device).catch(() => {})

    // Fetch AI Prediction for this device
    let aiPrediction = null
    try {
      const fifteenMinutesAgo = DateTime.now().minus({ minutes: 15 })
      const hasRequiredFields =
        device.latestPrediction &&
        device.latestPrediction.data_start_date &&
        device.latestPrediction.data_end_date
      const isFresh =
        device.lastPredictedAt && device.lastPredictedAt > fifteenMinutesAgo && hasRequiredFields

      if (isFresh && device.latestPrediction) {
        aiPrediction = device.latestPrediction
      } else {
        aiPrediction = await this.mlPredictionService.predictForDevice(device, latestMetrics)
      }
    } catch (err) {
      console.error('Failed to get AI prediction:', err)
    }

    // Fetch latest forensic incident ID
    const forensicIncident = await Incident.query()
      .where('device_id', id)
      .andWhere((q) => {
        q.where('message', 'like', '%validation failed%').orWhere(
          'message',
          'like',
          '%anomaly detected%'
        )
      })
      .orderBy('triggered_at', 'desc')
      .first()

    const latestForensicId = forensicIncident ? forensicIncident.id : null

    return {
      device: device.toJSON(),
      metrics,
      latestMetrics,
      incidents,
      aiPrediction,
      latestForensicId,
    }
  }

  async getLatestMetrics(device: Device): Promise<Record<string, any>> {
    const latestBatches = await db
      .from('metrics')
      .where('device_id', device.id)
      .groupBy('metric_type')
      .select('metric_type')
      .select(db.raw('MAX(collected_at) as latest_ts'))

    if (latestBatches.length === 0) return {}

    const rows = await Metric.query()
      .where('device_id', device.id)
      .andWhere((q) => {
        for (const batch of latestBatches) {
          q.orWhere((sq) => {
            sq.where('metric_type', batch.metric_type).andWhere('collected_at', batch.latest_ts)
          })
        }
      })
      .select('metric_type', 'value', 'unit', 'identifier', 'collected_at', 'metadata')

    const result: Record<string, any> = {}
    for (const m of rows) {
      const data = {
        value: m.value,
        unit: m.unit,
        collected_at: m.collectedAt.toMillis(),
        metadata: typeof m.metadata === 'string' ? JSON.parse(m.metadata) : m.metadata,
      }

      if (m.metricType === 'disk' && m.identifier) {
        if (!result.disk) result.disk = {}
        result.disk[m.identifier] = data
      } else if (m.metricType === 'custom' && m.identifier) {
        if (!result.custom) result.custom = {}
        result.custom[m.identifier] = data
      } else {
        result[m.metricType] = data
      }
    }
    return result
  }

  private mapDataToCamelCase(data: any) {
    const result: any = {}
    for (const key in data) {
      if (key === 'custom_oids') continue
      const camelKey = key.replace(/_([a-z])/g, (g) => g[1].toUpperCase())
      result[camelKey] = data[key]
    }
    if (data.custom_oids) result.custom_oids = data.custom_oids
    return result
  }

  async create(data: any, userId: number) {
    const mappedData = this.mapDataToCamelCase(data)
    const device = await Device.create({
      ...mappedData,
      userId,
      status: 'unknown' as any,
    })

    if (data.custom_oids && Array.isArray(data.custom_oids)) {
      await device.related('customOids').createMany(data.custom_oids)
    }

    // Attempt initial name sync
    try {
      const info = await this.protocol.resolve(device).getSystemInfo(device)

      if (info && (info.sysName || info.sysDescr)) {
        if (info.sysName) {
          device.sysName = String(info.sysName)
          device.name = `${String(info.sysName)} (${device.connectionType})`
        }
        if (info.sysDescr) device.sysDescr = String(info.sysDescr)
        if (info.sysLocation) device.sysLocation = String(info.sysLocation)
        if (info.sysContact) device.sysContact = String(info.sysContact)
        await device.save()
      }
    } catch {
      /* ignore */
    }

    return this.show(device.id, userId) // Pass userId to show
  }

  async update(id: number, data: any, userId: number) {
    const mappedData = this.mapDataToCamelCase(data)
    const device = await this.show(id, userId) // Pass userId to show
    device.merge(mappedData)
    await device.save()

    if (data.custom_oids && Array.isArray(data.custom_oids)) {
      await device.related('customOids').query().delete()
      await device.related('customOids').createMany(data.custom_oids)
    }

    try {
      const info = await this.protocol.resolve(device).getSystemInfo(device)

      if (info && (info.sysName || info.sysDescr)) {
        if (info.sysName) {
          device.sysName = String(info.sysName)
          device.name = `${String(info.sysName)} (${device.connectionType})`
        }
        if (info.sysDescr) device.sysDescr = String(info.sysDescr)
        if (info.sysLocation) device.sysLocation = String(info.sysLocation)
        if (info.sysContact) device.sysContact = String(info.sysContact)
        await device.save()
      }
    } catch {
      /* ignore */
    }

    return this.show(id, userId) // Pass userId to show
  }

  async destroy(id: number, userId: number) {
    const device = await this.show(id, userId) // Pass userId to show

    // Delete ML models and Heavy Logs first
    await this.mlPredictionService.deleteModels(id)
    await this.heavyLogging.deleteLogs(id)

    await device.delete()
  }

  async testConnection(data: any) {
    // The frontend sends snake_case keys but Device model uses camelCase
    const mapped: any = {
      ipAddress: data.ip_address || data.ipAddress,
      connectionType: data.connection_type || data.connectionType || 'snmp',
      snmpVersion: Number(data.snmp_version ?? data.snmpVersion ?? 2),
      snmpCommunity: data.snmp_community || data.snmpCommunity || 'public',
      snmpPort: Number(data.snmp_port ?? data.snmpPort ?? 161),
      snmpTimeout: Number(data.snmp_timeout ?? data.snmpTimeout ?? 5),
      snmpRetries: Number(data.snmp_retries ?? data.snmpRetries ?? 1),
      snmpUsername: data.snmp_username || data.snmpUsername || '',
      snmpAuthProtocol: data.snmp_auth_protocol || data.snmpAuthProtocol || 'SHA',
      snmpAuthPassword: data.snmp_auth_password || data.snmpAuthPassword || '',
      snmpPrivProtocol: data.snmp_priv_protocol || data.snmpPrivProtocol || 'AES',
      snmpPrivPassword: data.snmp_priv_password || data.snmpPrivPassword || '',
      snmpSecurityLevel: data.snmp_security_level || data.snmpSecurityLevel || 'noAuthNoPriv',
      winrmPort: Number(data.winrm_port ?? data.winrmPort ?? 5985),
      winrmUsername: data.winrm_username || data.winrmUsername || '',
      winrmPassword: data.winrm_password || data.winrmPassword || '',
      winrmUseHttps: Boolean(data.winrm_use_https ?? data.winrmUseHttps),
      winrmVerifySsl: Boolean(data.winrm_verify_ssl ?? data.winrmVerifySsl),
      agentPort: Number(data.agent_port ?? data.agentPort ?? 3001),
      agentToken: data.agent_token || data.agentToken || '',
      agentUseHttps: Boolean(data.agent_use_https ?? data.agentUseHttps),
    }

    const tempDevice = new Device()
    tempDevice.merge(mapped)

    if (tempDevice.connectionType === 'winrm') {
      return this.protocol.winrmService.testConnection(tempDevice)
    }

    if (tempDevice.connectionType === 'local_agent') {
      const info = await this.protocol.agentService.getSystemInfo(tempDevice)
      if (info) {
        return { success: true, message: 'Connected to Agent', system_info: info }
      }
      return { success: false, message: 'Failed to connect to Agent' }
    }

    const result = await this.protocol.snmpService.testConnection(tempDevice)
    if (result.success) {
      const info = await this.protocol.snmpService.getSystemInfo(tempDevice)
      return { ...result, system_info: info }
    }
    return result
  }

  async poll(id: number, userId: number) {
    const device = await this.show(id, userId) // Pass userId to show
    await this.collectorService.collectForDevice(device)
  }

  async trainModel(id: number, userId: number) {
    const device = await this.show(id, userId) // Pass userId to show
    const trainResult = (await this.mlPredictionService.trainForDevice(device.id)) as {
      success: boolean
      error?: string
    }

    if (!trainResult.success) {
      return { success: false, error: trainResult.error || 'Training failed' }
    }

    await device.refresh()

    // Return fresh prediction after training
    const latestMetrics = await this.getLatestMetrics(device)
    const prediction = await this.mlPredictionService.predictForDevice(device, latestMetrics)

    // Fetch AI train interval from settings
    const aiIntervalSetting = await Setting.findBy('key', 'ai_train_interval')
    const aiTrainInterval = aiIntervalSetting
      ? Number.parseInt(aiIntervalSetting.value || '24')
      : 24

    const nextTrainAt = device.lastTrainedAt
      ? device.lastTrainedAt.plus({ hours: aiTrainInterval })
      : DateTime.now()

    // Emit broadcast event
    await this.broadcast.emit('ai_insights', 'ai_insights.updated', {
      deviceId: device.id,
      deviceName: device.name,
      status: device.status,
      ip_address: device.ipAddress,
      device_group: device.group?.name || 'Unassigned',
      spec: device.spec
        ? {
            os_name: device.spec.osName,
            os_version: device.spec.osVersion,
            cpu_cores: device.spec.cpuCores,
            ram_total_gb: device.spec.ramTotalGb,
            storage_total_gb: device.spec.storageTotalGb,
          }
        : null,
      metrics: {
        cpu: latestMetrics.cpu?.value ? Number(latestMetrics.cpu.value).toFixed(2) : (0).toFixed(2),
        memory: latestMetrics.memory?.value
          ? Number(latestMetrics.memory.value).toFixed(2)
          : (0).toFixed(2),
      },
      prediction: prediction,
      last_trained_at: device.lastTrainedAt?.toISO(),
      next_train_at: nextTrainAt.toISO(),
    })

    // Return the result
    return {
      success: true,
      deviceId: device.id,
      deviceName: device.name,
      status: device.status,
      ip_address: device.ipAddress,
      device_group: device.group?.name || 'Unassigned',
      spec: device.spec
        ? {
            os_name: device.spec.osName,
            os_version: device.spec.osVersion,
            cpu_cores: device.spec.cpuCores,
            ram_total_gb: device.spec.ramTotalGb,
            storage_total_gb: device.spec.storageTotalGb,
          }
        : null,
      metrics: {
        cpu: latestMetrics.cpu?.value ? Number(latestMetrics.cpu.value).toFixed(2) : (0).toFixed(2),
        memory: latestMetrics.memory?.value
          ? Number(latestMetrics.memory.value).toFixed(2)
          : (0).toFixed(2),
      },
      prediction: prediction,
      last_trained_at: device.lastTrainedAt?.toISO(),
      next_train_at: nextTrainAt.toISO(),
    }
  }

  async getMetrics(
    id: number,
    userId: number, // Added userId
    query: { hours?: number; minutes?: number; metric_type?: string } = {}
  ) {
    const hours = query.hours ?? 24
    let timeAgo: Date
    if (query.minutes) {
      timeAgo = new Date(Date.now() - query.minutes * 60 * 1000)
    } else {
      timeAgo = new Date(Date.now() - hours * 60 * 60 * 1000)
    }

    const qb = Metric.query()
      .where('device_id', id)
      .where('collected_at', '>=', timeAgo)
      .whereNotIn('metric_type', ['offline'])
      .orderBy('collected_at', 'desc')

    if (query.metric_type) {
      qb.where('metric_type', query.metric_type)
    }

    const rawMetrics = await qb

    const metrics: Record<string, any[]> = {}
    for (const m of rawMetrics.reverse()) {
      if (!metrics[m.metricType]) metrics[m.metricType] = []
      metrics[m.metricType].push({
        value: Number(m.value),
        collected_at: m.collectedAt.toMillis(),
        identifier: m.identifier,
      })
    }

    const device = await this.show(id, userId) // Pass userId to show
    const latest = await this.getLatestMetrics(device)

    return { ...metrics, latest }
  }

  async getDeviceWithMetrics(id: number, userId?: number) {
    const qb = Device.query().where('id', id)
    if (userId) qb.where('user_id', userId)
    const device = await qb.firstOrFail()
    return this.protocol.resolve(device).getProcesses(device)
  }

  async getProcesses(id: number, userId: number) {
    // Updated to accept userId
    const device = await this.show(id, userId) // Pass userId to show
    return this.protocol.resolve(device).getProcesses(device)
  }

  async getGroups() {
    return DeviceGroup.query().orderBy('name', 'asc')
  }

  /**
   * Get paginated metrics history for a device.
   */
  async getMetricsHistory(
    id: number,
    query: { page?: number; limit?: number; metric_type?: string; hours?: number } = {},
    userId: number
  ) {
    // Verify device belongs to user
    await this.show(id, userId)

    const page = query.page || 1
    const limit = query.limit || 25
    const hours = query.hours || 24
    const since = DateTime.now().minus({ hours }).toJSDate()

    const qb = Metric.query()
      .where('device_id', id)
      .where('collected_at', '>=', since)
      .whereNotIn('metric_type', ['offline'])

    if (query.metric_type) {
      qb.where('metric_type', query.metric_type)
    }

    const result = await qb.orderBy('collected_at', 'desc').paginate(page, limit)

    return formatPaginatedResponse(result)
  }
}
