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
import PredictionHistory from '#models/prediction_history'
import HeavyLoggingService from '#services/heavy_logging_service'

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
        uptimeMap[m.device_id] = {
          value: Number(m.value),
          collected_at: m.collected_at.toISO(),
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
      ? Number(aiIntervalSetting.value || '24')
      : 24

    for (const device of devices) {
      const latestMetrics = await this.getLatestMetrics(device)

      // Prevent running prediction purely if no metrics ever collected
      if (Object.keys(latestMetrics).length === 0) continue

      let aiPrediction = null
      try {
        const fifteenMinutesAgo = DateTime.now().minus({ minutes: 15 })
        const hasRequiredFields =
          device.latest_prediction &&
          device.latest_prediction.data_start_date &&
          device.latest_prediction.data_end_date
        const isFresh =
          device.last_predicted_at &&
          device.last_predicted_at > fifteenMinutesAgo &&
          hasRequiredFields

        if (isFresh && device.latest_prediction) {
          aiPrediction = device.latest_prediction
        } else {
          aiPrediction = await this.mlPredictionService.predictForDevice(device, latestMetrics)
        }
      } catch (err) {
        console.error(`Failed to get AI prediction for device ${device.id}`, err)
      }

      // Calculate next training time
      const nextTrainAt = device.last_trained_at
        ? device.last_trained_at.plus({ hours: aiTrainInterval })
        : DateTime.now()

      results.push({
        id: device.id,
        name: device.name,
        ip_address: device.ip_address,
        status: device.status,
        connection_type: device.connection_type,
        device_group: device.group?.name || 'Unassigned',
        spec: device.spec
          ? {
              os_name: device.spec.os_name,
              os_version: device.spec.os_version,
              cpu_cores: device.spec.cpu_cores,
              ram_total_gb: device.spec.ram_total_gb,
              storage_total_gb: device.spec.storage_total_gb,
            }
          : null,
        metrics: {
          cpu: latestMetrics.cpu?.value ? Number(latestMetrics.cpu.value).toFixed(2) : 0,
          memory: latestMetrics.memory?.value ? Number(latestMetrics.memory.value).toFixed(2) : 0,
        },
        prediction: aiPrediction,
        last_trained_at: device.last_trained_at,
        next_train_at: nextTrainAt.toISO(),
        created_at: device.created_at,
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
      .preload('custom_oids')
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
      if (!metrics[m.metric_type]) metrics[m.metric_type] = []
      metrics[m.metric_type].push({
        value: Number(m.value),
        collected_at: m.collected_at.toMillis(),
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
        device.latest_prediction &&
        device.latest_prediction.data_start_date &&
        device.latest_prediction.data_end_date
      const isFresh =
        device.last_predicted_at &&
        device.last_predicted_at > fifteenMinutesAgo &&
        hasRequiredFields

      if (isFresh && device.latest_prediction) {
        aiPrediction = device.latest_prediction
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
        collected_at: m.collected_at.toMillis(),
        metadata: typeof m.metadata === 'string' ? JSON.parse(m.metadata) : m.metadata,
      }

      if (m.metric_type === 'disk' && m.identifier) {
        if (!result.disk) result.disk = {}
        result.disk[m.identifier] = data
      } else if (m.metric_type === 'custom' && m.identifier) {
        if (!result.custom) result.custom = {}
        result.custom[m.identifier] = data
      } else {
        result[m.metric_type] = data
      }
    }
    return result
  }

  async create(data: any, userId: number) {
    const device = await Device.create({
      ...data,
      user_id: userId,
      status: 'unknown' as any,
    })

    if (data.custom_oids && Array.isArray(data.custom_oids)) {
      await device.related('custom_oids').createMany(data.custom_oids)
    }

    // Attempt initial name sync
    try {
      const info = await this.protocol.resolve(device).getSystemInfo(device)

      if (info && (info.sys_name || info.sys_descr)) {
        if (info.sys_name) {
          device.sys_name = String(info.sys_name)
          device.name = `${String(info.sys_name)} (${device.connection_type})`
        }
        if (info.sys_descr) device.sys_descr = String(info.sys_descr)
        if (info.sys_location) device.sys_location = String(info.sys_location)
        if (info.sys_contact) device.sys_contact = String(info.sys_contact)
        await device.save()
      }
    } catch {
      /* ignore */
    }

    return this.show(device.id, userId) // Pass userId to show
  }

  async update(id: number, data: any, userId: number) {
    const device = await this.show(id, userId) // Pass userId to show
    device.merge(data)
    await device.save()

    if (data.custom_oids && Array.isArray(data.custom_oids)) {
      await device.related('custom_oids').query().delete()
      await device.related('custom_oids').createMany(data.custom_oids)
    }

    try {
      const info = await this.protocol.resolve(device).getSystemInfo(device)

      if (info && (info.sys_name || info.sys_descr)) {
        if (info.sys_name) {
          device.sys_name = String(info.sys_name)
          device.name = `${String(info.sys_name)} (${device.connection_type})`
        }
        if (info.sys_descr) device.sys_descr = String(info.sys_descr)
        if (info.sys_location) device.sys_location = String(info.sys_location)
        if (info.sys_contact) device.sys_contact = String(info.sys_contact)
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
      ip_address: data.ip_address,
      connection_type: data.connection_type || 'snmp',
      snmp_version: Number(data.snmp_version ?? 2),
      snmp_community: data.snmp_community || 'public',
      snmp_port: Number(data.snmp_port ?? 161),
      snmp_timeout: Number(data.snmp_timeout ?? 5),
      snmp_retries: Number(data.snmp_retries ?? 1),
      snmp_username: data.snmp_username || '',
      snmp_auth_protocol: data.snmp_auth_protocol || 'SHA',
      snmp_auth_password: data.snmp_auth_password || '',
      snmp_priv_protocol: data.snmp_priv_protocol || 'AES',
      snmp_priv_password: data.snmp_priv_password || '',
      snmp_security_level: data.snmp_security_level || 'noAuthNoPriv',
      winrm_port: Number(data.winrm_port ?? 5985),
      winrm_username: data.winrm_username || '',
      winrm_password: data.winrm_password || '',
      winrm_use_https: Boolean(data.winrm_use_https),
      winrm_verify_ssl: Boolean(data.winrm_verify_ssl),
      agent_port: Number(data.agent_port ?? 3001),
      agent_token: data.agent_token || '',
      agent_use_https: Boolean(data.agent_use_https),
    }

    const tempDevice = new Device()
    tempDevice.merge(mapped)

    if (tempDevice.connection_type === 'winrm') {
      return this.protocol.winrmService.testConnection(tempDevice)
    }

    if (tempDevice.connection_type === 'local_agent') {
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
      ? Number(aiIntervalSetting.value || '24')
      : 24

    const nextTrainAt = device.last_trained_at
      ? device.last_trained_at.plus({ hours: aiTrainInterval })
      : DateTime.now()

    // Emit broadcast event
    await this.broadcast.emit('ai_insights', 'ai_insights.updated', {
      device_id: device.id,
      device_name: device.name,
      status: device.status,
      ip_address: device.ip_address,
      connection_type: device.connection_type,
      device_group: device.group?.name || 'Unassigned',
      spec: device.spec
        ? {
            os_name: device.spec.os_name,
            os_version: device.spec.os_version,
            cpu_cores: device.spec.cpu_cores,
            ram_total_gb: device.spec.ram_total_gb,
            storage_total_gb: device.spec.storage_total_gb,
          }
        : null,
      metrics: {
        cpu: latestMetrics.cpu?.value ? Number(latestMetrics.cpu.value).toFixed(2) : (0).toFixed(2),
        memory: latestMetrics.memory?.value
          ? Number(latestMetrics.memory.value).toFixed(2)
          : (0).toFixed(2),
      },
      prediction: prediction,
      last_trained_at: device.last_trained_at?.toISO(),
      next_train_at: nextTrainAt.toISO(),
    })

    // Return the result
    return {
      success: true,
      device_id: device.id,
      device_name: device.name,
      status: device.status,
      ip_address: device.ip_address,
      device_group: device.group?.name || 'Unassigned',
      spec: device.spec
        ? {
            os_name: device.spec.os_name,
            os_version: device.spec.os_version,
            cpu_cores: device.spec.cpu_cores,
            ram_total_gb: device.spec.ram_total_gb,
            storage_total_gb: device.spec.storage_total_gb,
          }
        : null,
      metrics: {
        cpu: latestMetrics.cpu?.value ? Number(latestMetrics.cpu.value).toFixed(2) : (0).toFixed(2),
        memory: latestMetrics.memory?.value
          ? Number(latestMetrics.memory.value).toFixed(2)
          : (0).toFixed(2),
      },
      prediction: prediction,
      last_trained_at: device.last_trained_at?.toISO(),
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
      if (!metrics[m.metric_type]) metrics[m.metric_type] = []
      metrics[m.metric_type].push({
        value: Number(m.value),
        collected_at: m.collected_at.toMillis(),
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
    const json = result.serialize()

    const data = json.data.map((m: any) => ({
      ...m,
      collected_at: m.collected_at,
      metric_type: m.metric_type,
    }))

    return {
      data,
      meta: {
        total: json.meta.total,
        per_page: json.meta.perPage,
        current_page: json.meta.currentPage,
        last_page: json.meta.lastPage,
        first_page: json.meta.firstPage,
        first_page_url: json.meta.firstPageUrl,
        last_page_url: json.meta.lastPageUrl,
        next_page_url: json.meta.nextPageUrl,
        previous_page_url: json.meta.previousPageUrl,
      },
    }
  }

  /**
   * Get prediction history for a device.
   */
  async getPredictionHistory(id: number, userId: number, limit: number = 50) {
    // Verify device belongs to user
    await this.show(id, userId)

    return await PredictionHistory.query()
      .where('device_id', id)
      .orderBy('created_at', 'desc')
      .limit(limit)
  }
}
