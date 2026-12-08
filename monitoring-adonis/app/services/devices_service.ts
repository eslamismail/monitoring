// HMR Kick
import { DateTime } from 'luxon'
import { inject } from '@adonisjs/core'
import Device from '#models/device'
import User from '#models/user'
import ProtocolResolver from '#services/protocol_resolver'
import MetricCollectorService from '#services/metric_collector_service'
import MlPredictionService from '#services/ml_prediction_service'
import db from '@adonisjs/lucid/services/db'
import Metric from '#models/metric'
import Incident from '#models/incident'
import PredictionHistory from '#models/prediction_history'
import HeavyLoggingService from '#services/heavy_logging_service'
import DockerService from '#services/docker_service'
import SettingsService from '#services/settings_service'
import DeviceActiveUser from '#models/device_active_user'
import logger from '@adonisjs/core/services/logger'
import BroadcastService from '#services/broadcast_service'
import DeviceDatabase from '#models/device_database'
import { DeviceStatus } from '../enums/device_status.js'
import MetricCacheService from '#services/metric_cache_service'

import { escapeLikePattern } from '#helpers/string_helper'

@inject()
export default class DevicesService {
  constructor(
    private protocol: ProtocolResolver,
    private collectorService: MetricCollectorService,
    private mlPredictionService: MlPredictionService,
    private heavyLogging: HeavyLoggingService,
    private dockerService: DockerService,
    private settingsService: SettingsService,
    private metricCacheService: MetricCacheService
  ) {}

  /**
   * List devices with optional filtering and pagination, scoped to user.
   */
  async index(user: User, query: any = {}) {
    const page = query.page || 1
    const limit = query.limit !== undefined ? Number(query.limit) : 15

    const qb = Device.query()
    if (
      !(await user.hasRole('admin')) &&
      !(await user.hasRole('super_admin')) &&
      !(await user.hasRole('superadmin'))
    ) {
      qb.where('user_id', user.id)
    }
    qb.select('*')
      .select(
        db
          .from('incidents')
          .select('id')
          .whereRaw('device_id = devices.id')
          .whereNull('parent_id')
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
      .select(
        db
          .from('incidents')
          .count('*')
          .whereRaw('device_id = devices.id')
          .whereNull('parent_id')
          .andWhere('status', 'open')
          .as('open_incidents_count')
      )
      .select(
        db
          .from('incidents')
          .count('*')
          .whereRaw('device_id = devices.id')
          .whereNull('parent_id')
          .andWhere('status', 'acknowledged')
          .as('acknowledged_incidents_count')
      )
      .preload('spec')

    if (query.search) {
      const search = escapeLikePattern(query.search)
      qb.where((q) => {
        q.where('name', 'like', `%${search}%`)
          .orWhere('ip_address', 'like', `%${search}%`)
          .orWhere('hostname', 'like', `%${search}%`)
      })
    }

    if (query.status) {
      qb.where('status', query.status)
    }

    // limit=-1 means fetch all rows without pagination
    if (limit === -1) {
      const allDevices = await qb.orderBy('name', 'asc')

      // Fetch latest uptime
      const deviceIds = allDevices.map((d) => d.id)
      if (deviceIds.length > 0) {
        const uptimes = await db
          .from('metrics_latest')
          .whereIn('device_id', deviceIds)
          .where('metric_type', 'uptime')
          .select('device_id', 'value', 'collected_at')

        const uptimeMap: Record<number, any> = {}
        for (const m of uptimes) {
          uptimeMap[m.device_id] = {
            value: Number(m.value),
            collected_at: new Date(m.collected_at).toISOString(),
          }
        }

        for (const device of allDevices) {
          device.$extras.uptime = uptimeMap[device.id] || null
        }
      }

      const data = allDevices.map((device) => ({
        ...device.serialize(),
        uptime: device.$extras.uptime || null,
        latest_forensic_id: device.$extras.latest_forensic_id || null,
        open_incidents_count: Number(device.$extras.open_incidents_count || 0),
        acknowledged_incidents_count: Number(device.$extras.acknowledged_incidents_count || 0),
      }))

      return {
        data,
        meta: {
          total: data.length,
          per_page: data.length,
          current_page: 1,
          last_page: 1,
          first_page: 1,
          first_page_url: '',
          last_page_url: '',
          next_page_url: null,
          previous_page_url: null,
        },
      }
    }

    const result = await qb.orderBy('name', 'asc').paginate(page, limit)

    // Fetch latest uptime for these devices
    const deviceIds = result.map((d) => d.id)
    if (deviceIds.length > 0) {
      const uptimes = await db
        .from('metrics_latest')
        .whereIn('device_id', deviceIds)
        .where('metric_type', 'uptime')
        .select('device_id', 'value', 'collected_at')

      const uptimeMap: Record<number, any> = {}
      for (const m of uptimes) {
        uptimeMap[m.device_id] = {
          value: Number(m.value),
          collected_at: new Date(m.collected_at).toISOString(),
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
        open_incidents_count: Number(original.$extras.open_incidents_count || 0),
        acknowledged_incidents_count: Number(original.$extras.acknowledged_incidents_count || 0),
      }
    })

    return serialized
  }

  /**
   * Get batch AI predictions for all active devices of a user.
   */
  async getAllAiPredictions(user: User) {
    // Fetch devices for the user with necessary relations
    const qb = Device.query()
    if (
      !(await user.hasRole('admin')) &&
      !(await user.hasRole('super_admin')) &&
      !(await user.hasRole('superadmin'))
    ) {
      qb.where('user_id', user.id)
    }
    const devices = await qb.preload('spec')

    // Retrieve AI training interval once
    const aiTrainInterval = await this.settingsService.get<number>('ai_train_interval', 24, user.id)

    // Batch fetch latest metrics for all devices to avoid N+1 queries
    const deviceIds = devices.map((d) => d.id)
    const allLatestMetrics = await this.getLatestMetricsForDevices(deviceIds)

    // Process each device in parallel to reduce overall latency
    const devicePromises = devices.map(async (device) => {
      // Get pre-fetched metrics for this device
      const latestMetrics = allLatestMetrics[device.id] || {}

      // Skip devices without any metrics
      if (Object.keys(latestMetrics).length === 0) return null

      // Determine whether we can reuse a recent prediction
      let aiPrediction = null
      try {
        const fifteenMinutesAgo = DateTime.now().minus({ minutes: 15 })
        const hasRequiredFields =
          device.latest_prediction && device.latest_prediction.predicted_hours !== undefined
        const isFresh =
          device.last_predicted_at &&
          device.last_predicted_at > fifteenMinutesAgo &&
          hasRequiredFields

        if (isFresh && device.latest_prediction) {
          aiPrediction = device.latest_prediction
        } else {
          // Per user feedback: Strictly await fresh prediction if stale
          aiPrediction = await this.mlPredictionService
            .predictForDevice(device, latestMetrics)
            .catch((err) => {
              logger.error(`Failed fresh AI prediction for device ${device.id}`, err)
              return device.latest_prediction // Fallback to old if failed
            })
        }
      } catch (err) {
        logger.error(`Error initiating AI prediction for device ${device.id}`, err)
      }

      // Compute next training timestamp based on interval
      const nextTrainAt = device.last_trained_at
        ? device.last_trained_at.plus({ hours: aiTrainInterval })
        : DateTime.now()

      return {
        id: device.id,
        name: device.name,
        ip_address: device.ip_address,
        status: device.status,
        connection_type: device.connection_type,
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
          cpu: latestMetrics.cpu?.value ? Number(latestMetrics.cpu.value).toFixed(2) : '0.00',
          memory: latestMetrics.memory?.value
            ? Number(latestMetrics.memory.value).toFixed(2)
            : '0.00',
        },
        prediction: aiPrediction,
        last_trained_at: device.last_trained_at,
        next_train_at: nextTrainAt.toISO(),
        created_at: device.created_at,
      }
    })

    // Resolve all promises and filter out any null entries (devices without metrics)
    const results = (await Promise.all(devicePromises)).filter(Boolean) as any[]

    // Sort results so the most critical servers (lowest predicted hours) appear first
    return results.sort((a, b) => {
      const aHours = a?.prediction?.predicted_hours ?? Number.MAX_SAFE_INTEGER
      const bHours = b?.prediction?.predicted_hours ?? Number.MAX_SAFE_INTEGER
      return aHours - bHours
    })
  }

  async show(id: number, user: User) {
    const qb = Device.query().where('id', id)
    if (
      !(await user.hasRole('admin')) &&
      !(await user.hasRole('super_admin')) &&
      !(await user.hasRole('superadmin'))
    ) {
      qb.where('user_id', user.id)
    }
    const device = await qb
      .preload('custom_oids')
      .preload('spec')
      .preload('databases')
      .firstOrFail()
    return device
  }

  async getShowData(id: number, user: User) {
    const oneHourAgo = DateTime.now().minus({ hour: 1 }).toSQL()

    // 1. Parallel Independent Data Fetching
    const [
      device,
      rawMetrics,
      incidents,
      forensicIncident,
      latestMetrics,
      predictionHistory,
      openIncidentsRes,
      acknowledgedIncidentsRes,
    ] = await Promise.all([
      this.show(id, user),
      Metric.query()
        .where('device_id', id)
        .where('collected_at', '>=', oneHourAgo!)
        .orderBy('collected_at', 'asc'),
      Incident.query()
        .where('device_id', id)
        .whereNull('parent_id')
        .orderBy('triggered_at', 'desc')
        .limit(10),
      Incident.query()
        .where('device_id', id)
        .whereNull('parent_id')
        .andWhere((q) => {
          q.where('message', 'like', '%validation failed%').orWhere(
            'message',
            'like',
            '%anomaly detected%'
          )
        })
        .orderBy('triggered_at', 'desc')
        .first(),
      this.getLatestMetricsById(id),
      this.getPredictionHistory(id, user, 20),
      Incident.query()
        .where('device_id', id)
        .whereNull('parent_id')
        .andWhere('status', 'open')
        .count('* as total'),
      Incident.query()
        .where('device_id', id)
        .whereNull('parent_id')
        .andWhere('status', 'acknowledged')
        .count('* as total'),
    ])

    // Trigger background collection (non-blocking)
    this.collectorService.collectForDevice(device).catch(() => {})

    // 2. Parallel Data Processing
    // Group raw metrics by type
    const metrics: Record<string, any[]> = {}
    for (const m of rawMetrics) {
      if (!metrics[m.metric_type]) metrics[m.metric_type] = []
      metrics[m.metric_type].push({
        value: Number(m.value),
        collected_at: m.collected_at.toMillis(),
        identifier: m.identifier,
      })
    }

    // Merge recent unpersisted metrics from in-memory cache
    const recentCached = this.metricCacheService.getRecent(id, DateTime.now().minus({ hour: 1 }))
    for (const m of recentCached) {
      if (!metrics[m.metric_type]) metrics[m.metric_type] = []
      const ts =
        m.collected_at instanceof DateTime
          ? m.collected_at.toMillis()
          : new Date(m.collected_at).getTime()
      metrics[m.metric_type].push({
        value: Number(m.value),
        collected_at: ts,
        identifier: m.identifier || undefined,
      })
    }

    // Sort and deduplicate by collected_at and identifier
    for (const type of Object.keys(metrics)) {
      metrics[type].sort((a, b) => a.collected_at - b.collected_at)
      metrics[type] = metrics[type].filter(
        (item, index, self) =>
          index ===
          self.findIndex(
            (t) => t.collected_at === item.collected_at && t.identifier === item.identifier
          )
      )
    }

    const latestForensicId = forensicIncident ? forensicIncident.id : null
    const openIncidentsCount = Number(openIncidentsRes[0]?.$extras?.total || 0)
    const acknowledgedIncidentsCount = Number(acknowledgedIncidentsRes[0]?.$extras?.total || 0)

    return {
      device: device.toJSON(),
      metrics,
      latestMetrics,
      incidents,
      latestForensicId,
      openIncidentsCount,
      acknowledgedIncidentsCount,
      predictionHistory,
    }
  }

  async getLatestMetrics(device: Device): Promise<Record<string, any>> {
    return this.getLatestMetricsById(device.id)
  }

  async getLatestMetricsById(id: number): Promise<Record<string, any>> {
    const data = await this.getLatestMetricsForDevices([id])
    return data[id] || {}
  }

  /**
   * Batch version of getLatestMetricsById to avoid N+1 queries.
   * Checks in-memory cache first, falling back to database for any cold/missing devices.
   */
  async getLatestMetricsForDevices(ids: number[]): Promise<Record<number, Record<string, any>>> {
    if (ids.length === 0) return {}

    const result: Record<number, Record<string, any>> = {}
    const missingIds: number[] = []

    for (const id of ids) {
      const cached = this.metricCacheService.getLatest(id)
      if (cached && Object.keys(cached).length > 0) {
        result[id] = cached
      } else {
        missingIds.push(id)
      }
    }

    if (missingIds.length === 0) {
      return result
    }

    const rows = await db
      .from('metrics_latest')
      .whereIn('device_id', missingIds)
      .select('device_id', 'metric_type', 'value', 'unit', 'identifier', 'collected_at', 'metadata')

    if (rows.length === 0) return result

    for (const m of rows) {
      if (!result[m.device_id]) result[m.device_id] = {}

      const data = {
        value: m.value,
        unit: m.unit,
        collected_at: new Date(m.collected_at).getTime(),
        metadata: typeof m.metadata === 'string' ? JSON.parse(m.metadata) : m.metadata,
      }

      const type = m.metric_type
      if (
        (type === 'disk' ||
          type === 'custom' ||
          type === 'database' ||
          type.startsWith('network')) &&
        m.identifier
      ) {
        if (!result[m.device_id][type]) result[m.device_id][type] = {}
        result[m.device_id][type][m.identifier] = data
      } else {
        result[m.device_id][type] = data
      }
    }

    // Prime cache with loaded values
    for (const id of missingIds) {
      if (result[id]) {
        this.metricCacheService.primeLatest(id, result[id])
      }
    }

    return result
  }

  async create(data: any, user: User) {
    const name =
      data.name && typeof data.name === 'string' && data.name.trim() !== ''
        ? data.name.trim()
        : data.hostname && typeof data.hostname === 'string' && data.hostname.trim() !== ''
          ? data.hostname.trim()
          : data.ip_address || 'Unnamed Device'

    const device = await Device.create({
      ...data,
      name,
      user_id: user.id,
      status: 'unknown' as any,
    })

    if (
      data.custom_oids &&
      Array.isArray(data.custom_oids) &&
      (await user.hasFeature('Custom OIDs'))
    ) {
      await device.related('custom_oids').createMany(data.custom_oids)
    }

    // Create database configs if provided
    if (data.databases && Array.isArray(data.databases) && (await user.hasFeature('Database'))) {
      await device.related('databases').createMany(data.databases)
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

    return this.show(device.id, user)
  }

  async update(id: number, data: any, user: User) {
    const device = await this.show(id, user)

    // Remove empty sensitive fields to avoid overwriting existing values
    const sensitiveFields = [
      'snmp_auth_password',
      'snmp_priv_password',
      'winrm_password',
      'agent_token',
    ]
    for (const field of sensitiveFields) {
      if (data[field] === '') {
        delete data[field]
      }
    }

    if (data.name !== undefined) {
      if (!data.name || typeof data.name !== 'string' || data.name.trim() === '') {
        delete data.name
      } else {
        data.name = data.name.trim()
      }
    }

    device.merge(data)
    await device.save()

    if (
      data.custom_oids &&
      Array.isArray(data.custom_oids) &&
      (await user.hasFeature('Custom OIDs'))
    ) {
      await device.related('custom_oids').query().delete()
      await device.related('custom_oids').createMany(data.custom_oids)
    }

    // Sync database configs: delete removed, update existing, create new
    if (data.databases && Array.isArray(data.databases) && (await user.hasFeature('Database'))) {
      const incomingIds = data.databases.filter((d: any) => d.id).map((d: any) => d.id)

      // Delete configs that were removed
      await DeviceDatabase.query()
        .where('device_id', device.id)
        .if(incomingIds.length > 0, (q) => q.whereNotIn('id', incomingIds))
        .if(incomingIds.length === 0, () => {})
        .delete()

      if (incomingIds.length === 0 && data.databases.length === 0) {
        // Delete all if empty array sent
        await DeviceDatabase.query().where('device_id', device.id).delete()
      }

      for (const dbData of data.databases) {
        if (dbData.id) {
          // Update existing
          const updateData: any = {
            label: dbData.label,
            db_type: dbData.db_type,
            db_host: dbData.db_host,
            db_port: dbData.db_port,
            db_username: dbData.db_username,
            is_active: dbData.is_active ?? true,
          }

          // Only update password if not empty
          if (dbData.db_password && dbData.db_password !== '') {
            updateData.db_password = dbData.db_password
          }

          await DeviceDatabase.query()
            .where('id', dbData.id)
            .where('device_id', device.id)
            .update(updateData)
        } else {
          // Create new
          await device.related('databases').create({
            label: dbData.label,
            db_type: dbData.db_type,
            db_host: dbData.db_host,
            db_port: dbData.db_port,
            db_username: dbData.db_username,
            db_password: dbData.db_password || '',
            is_active: dbData.is_active ?? true,
          })
        }
      }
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

    return this.show(id, user)
  }

  async toggleStatus(id: number, user: User) {
    const device = await this.show(id, user)
    if (device.status === DeviceStatus.DISABLED) {
      device.status = DeviceStatus.UNKNOWN
    } else {
      device.status = DeviceStatus.DISABLED
    }
    await device.save()
    return device
  }

  async destroy(id: number, user: User) {
    const device = await this.show(id, user)

    await this.mlPredictionService.deleteModels(id, device)
    await this.heavyLogging.deleteLogs(id)

    await device.delete()
  }

  async runSpeedTest(id: number, user: User) {
    const device = await this.show(id, user)
    if (device.connection_type !== 'local_agent') {
      throw new Error('Speed test is only supported for local agents')
    }
    return await this.protocol.agentService.runSpeedTest(device)
  }

  async testConnection(data: any) {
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
      const result = await this.protocol.winrmService.testConnection(tempDevice)
      if (result.success) {
        const isDockerAvailable = await this.dockerService
          .checkAvailability(tempDevice)
          .catch(() => false)
        return { ...result, docker_available: isDockerAvailable }
      }
      return result
    }

    if (tempDevice.connection_type === 'local_agent') {
      const [info, isDockerAvailable] = await Promise.all([
        this.protocol.agentService.getSystemInfo(tempDevice),
        this.dockerService.checkAvailability(tempDevice).catch(() => false),
      ])
      if (info) {
        const dbStatus = data.db_monitor ? 'Enabled' : null

        return {
          success: true,
          message: dbStatus ? `Connected to Agent (Database: ${dbStatus})` : 'Connected to Agent',
          system_info: info,
          db_status: dbStatus,
          docker_available: isDockerAvailable,
        }
      }
      return { success: false, message: 'Failed to connect to Agent' }
    }

    const result = await this.protocol.snmpService.testConnection(tempDevice)
    if (result.success) {
      const [info, isDockerAvailable] = await Promise.all([
        this.protocol.snmpService.getSystemInfo(tempDevice),
        this.dockerService.checkAvailability(tempDevice),
      ])
      return { ...result, system_info: info, docker_available: isDockerAvailable }
    }
    return result
  }

  async poll(id: number, user: User) {
    const device = await this.show(id, user)
    await this.collectorService.collectForDevice(device, true, true)
  }

  async trainModel(id: number, user: User) {
    const device = await this.show(id, user)
    await device.load('spec')

    const latestMetrics = await this.getLatestMetrics(device)

    device.last_trained_at = null
    await device.save()

    const payload: any = {
      device_id: device.id,
      device_name: device.name,
      status: device.status,
      ip_address: device.ip_address,
      connection_type: device.connection_type,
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
      prediction: { ...(device.latest_prediction || {}), status: 'training' },
      last_trained_at: null,
      next_train_at: null,
    }

    // Immediately notify frontend that training has started via websocket
    if (device.user_id) {
      const broadcastService = this.mlPredictionService['broadcast'] as BroadcastService
      broadcastService.emitToUser(device.user_id, 'ai_insights.updated', payload).catch(() => {})
    }

    this.mlPredictionService.trainForDevice(device.id).catch((err) => {
      logger.error(`[DevicesService] Background training trigger failed: ${err.message}`)
    })

    return { success: true, ...payload }
  }

  async getMetrics(
    id: number,
    user: User,
    query: { hours?: number; minutes?: number; metric_type?: string } = {}
  ) {
    const hours = query.hours ?? 24
    let timeAgo: Date
    if (query.minutes) {
      timeAgo = new Date(DateTime.now().toMillis() - query.minutes * 60 * 1000)
    } else {
      timeAgo = new Date(DateTime.now().toMillis() - hours * 60 * 60 * 1000)
    }

    // Determine interval for downsampling to keep payload size manageable
    // for charts (around 200-500 points per series max)
    let intervalSeconds = 0
    if (hours > 720) {
      // > 30 days: 6 hour intervals
      intervalSeconds = 6 * 3600
    } else if (hours > 168) {
      // > 7 days: 1 hour intervals
      intervalSeconds = 3600
    } else if (hours > 24) {
      // > 1 day: 15 minute intervals
      intervalSeconds = 900
    } else if (hours > 6) {
      // > 6 hours: 5 minute intervals
      intervalSeconds = 300
    }

    let rawMetrics: any[]

    if (intervalSeconds > 0) {
      // Read pre-aggregated buckets (metrics_rollups) instead of re-averaging raw rows on every
      // request. 5m/15m intervals come from 5-minute buckets, 1h/6h from hourly ones.
      // SUM(value_sum) / SUM(sample_count) is the exact average of the underlying raw samples.
      const sourceBucket = intervalSeconds >= 3600 ? 3600 : 300
      const qb = db
        .from('metrics_rollups')
        .select('metric_type')
        .select(db.raw('MAX(identifier) as identifier'))
        .select(db.raw('SUM(value_sum) / SUM(sample_count) as value'))
        .select(
          db.raw(
            `FLOOR(UNIX_TIMESTAMP(bucket_start) / ${intervalSeconds}) * ${intervalSeconds} as collected_at_ts`
          )
        )
        .where('device_id', id)
        .where('bucket_seconds', sourceBucket)
        .where('bucket_start', '>=', timeAgo)
        .whereNotIn('metric_type', ['offline'])

      if (query.metric_type) {
        qb.where('metric_type', query.metric_type)
      }

      qb.groupBy('metric_type', 'identifier_key', 'collected_at_ts').orderBy(
        'collected_at_ts',
        'desc'
      )

      rawMetrics = await qb
    } else {
      const qb = Metric.query()
        .where('device_id', id)
        .where('collected_at', '>=', timeAgo)
        .whereNotIn('metric_type', ['offline'])
        .orderBy('collected_at', 'desc')

      if (query.metric_type) {
        qb.where('metric_type', query.metric_type)
      }
      rawMetrics = await qb
    }

    const metrics: Record<string, any[]> = {}
    for (const m of rawMetrics.reverse()) {
      if (!metrics[m.metric_type]) metrics[m.metric_type] = []

      const ts = m.collected_at_ts
        ? Number(m.collected_at_ts) * 1000
        : (m.collected_at as DateTime).toMillis()

      metrics[m.metric_type].push({
        value: Number(m.value),
        collected_at: ts,
        identifier: m.identifier,
      })
    }

    const device = await this.show(id, user)
    const latest = await this.getLatestMetrics(device)

    return { ...metrics, latest }
  }

  async getDeviceWithMetrics(id: number, user?: User) {
    const qb = Device.query().where('id', id)
    if (
      user &&
      !(await user.hasRole('admin')) &&
      !(await user.hasRole('super_admin')) &&
      !(await user.hasRole('superadmin'))
    ) {
      qb.where('user_id', user.id)
    }
    const device = await qb.firstOrFail()
    return this.protocol.resolve(device).getProcesses(device)
  }

  async getProcesses(id: number, user: User) {
    const device = await this.show(id, user)
    return this.protocol.resolve(device).getProcesses(device)
  }

  async getMetricsHistory(
    id: number,
    query: { page?: number; limit?: number; metric_type?: string; hours?: number } = {},
    user: User
  ) {
    await this.show(id, user)

    // Real server-side pagination: never load a whole time window of raw rows into memory.
    const MAX_PER_PAGE = 500
    const hours = Math.min(query.hours || 24, 720)
    const since = DateTime.now().minus({ hours }).toJSDate()
    const requested = Number(query.limit)
    // -1 ("All" in the table) is capped too: one page is at most MAX_PER_PAGE rows.
    const perPage =
      requested > 0 ? Math.min(requested, MAX_PER_PAGE) : requested === -1 ? MAX_PER_PAGE : 15
    const page = Math.max(Number(query.page) || 1, 1)

    const countQuery = db
      .from('metrics')
      .where('device_id', id)
      .where('collected_at', '>=', since)
      .whereNotIn('metric_type', ['offline'])
    const pageQuery = Metric.query()
      .where('device_id', id)
      .where('collected_at', '>=', since)
      .whereNotIn('metric_type', ['offline'])
    if (query.metric_type) {
      countQuery.where('metric_type', query.metric_type)
      pageQuery.where('metric_type', query.metric_type)
    }

    const [countRow, rows] = await Promise.all([
      countQuery.count('* as total').first(),
      pageQuery
        .orderBy('collected_at', 'desc')
        .orderBy('id', 'desc')
        .limit(perPage)
        .offset((page - 1) * perPage),
    ])

    const total = Number(countRow?.total ?? 0)
    const data = rows.map((m: any) => ({
      ...m.serialize(),
      collected_at: m.collected_at,
      metric_type: m.metric_type,
    }))

    return {
      data,
      meta: {
        total,
        per_page: perPage,
        current_page: page,
        last_page: Math.max(Math.ceil(total / perPage), 1),
        first_page: 1,
      },
    }
  }

  async getPredictionHistory(id: number, user: User, limit: number = 50) {
    await this.show(id, user)
    const qb = PredictionHistory.query().where('device_id', id).orderBy('created_at', 'desc')
    if (limit !== -1) {
      qb.limit(limit)
    }
    return await qb
  }

  async getActiveUsers(id: number, user: User, query: any = {}) {
    await this.show(id, user)

    const page = query.page ? Number(query.page) : 1
    const limit = query.limit !== undefined ? Number(query.limit) : 15

    const qb = DeviceActiveUser.query()
      .where('device_id', id)
      .where('is_active', true)
      .orderBy('last_access', 'desc')

    if (query.search) {
      const s = `%${query.search}%`
      qb.where((q) => {
        q.where('ip_address', 'like', s)
          .orWhere('local_port', 'like', s)
          .orWhere('process_name', 'like', s)
          .orWhere('state', 'like', s)
          .orWhere('city', 'like', s)
          .orWhere('country', 'like', s)
          .orWhere('isp', 'like', s)
          .orWhere('reverse_dns', 'like', s)
      })
    }

    if (query.ports) {
      const ports = Array.isArray(query.ports) ? query.ports : query.ports.split(',')
      qb.whereIn('remote_port', ports)
    }

    if (limit === -1) {
      const rows = await qb
      return {
        data: rows,
        meta: {
          total: rows.length,
          per_page: rows.length,
          current_page: 1,
          last_page: 1,
        },
      }
    }

    // Clone for summary BEFORE pagination to avoid inherited LIMIT/OFFSET
    const summaryQb = qb.clone().clearOrder()

    const paginated = await qb.paginate(page, limit)
    const json = paginated.toJSON()

    // Aggregation for Map Bubbles (group by location)
    const bubbles = await summaryQb
      .clone()
      .clearSelect()
      .clearOrder()
      .whereNotNull('latitude')
      .select('latitude', 'longitude', 'city', 'country', 'isp')
      .groupBy('latitude', 'longitude', 'city', 'country', 'isp')
      .count('* as count')

    // Aggregation for Cards (group by country/port)
    const countryStats = await summaryQb
      .clone()
      .clearSelect()
      .clearOrder()
      .whereNotNull('country')
      .select('country', 'country_code', 'remote_port')
      .groupBy('country', 'country_code', 'remote_port')
      .count('* as count')

    const rawCountryStats = countryStats.map((s) => ({
      ...(typeof s.serialize === 'function' ? s.serialize() : s),
      count: Number(s.$extras?.count || (s as any).count),
    }))

    const rawBubbles = bubbles.map((b) => ({
      ...(typeof b.serialize === 'function' ? b.serialize() : b),
      count: Number(b.$extras?.count || (b as any).count),
    }))

    // 1. remotePorts
    const remotePorts = [
      ...new Set(
        rawCountryStats.filter((s: any) => s.remote_port).map((s: any) => String(s.remote_port))
      ),
    ].sort((a: any, b: any) => Number(a) - Number(b))

    // 2. bubbleData
    const bubbleData = rawBubbles.map((b: any) => ({
      lat: Number(b.latitude),
      lon: Number(b.longitude),
      z: Number(b.count || 1),
      city: b.city || 'Unknown',
      country: b.country || 'Unknown',
      isp: b.isp || 'Unknown',
    }))

    // 3. countryData
    const countryMap: Record<string, any> = {}
    for (const s of rawCountryStats as any[]) {
      const code = (s.country_code || '').toLowerCase()
      if (!code) continue
      if (!countryMap[code]) {
        countryMap[code] = { code, country: s.country, count: 0 }
      }
      countryMap[code].count += s.count
    }
    const countryData = Object.values(countryMap)

    // 4. countryPortData
    const countryPortMap: Record<string, any> = {}
    for (const s of rawCountryStats as any[]) {
      const country = s.country
      if (!country) continue
      const port = s.remote_port || 'Unknown'
      const countryCode = (s.country_code || '').toLowerCase()

      if (!countryPortMap[country]) {
        countryPortMap[country] = { country, countryCode, total: 0, ports: {} }
      }
      countryPortMap[country].total += s.count
      if (!countryPortMap[country].ports[port]) {
        countryPortMap[country].ports[port] = 0
      }
      countryPortMap[country].ports[port] += s.count
    }

    const countryPortData = Object.values(countryPortMap)
      .map((item: any) => {
        const allPorts = Object.entries(item.ports)
          .map(([port, count]) => ({
            port,
            count: Number(count),
            isCommon: [80, 443, 22, 21, 3389, 3306, 5432, 27017].includes(parseInt(port)),
          }))
          .sort((a, b) => {
            if (a.isCommon && !b.isCommon) return -1
            if (!a.isCommon && b.isCommon) return 1
            return b.count - a.count
          })

        return {
          ...item,
          displayPorts: allPorts.slice(0, 5),
          othersCount: allPorts.slice(5).reduce((sum, p) => sum + p.count, 0),
          othersTotal: allPorts.length > 5 ? allPorts.length - 5 : 0,
        }
      })
      .sort((a: any, b: any) => b.total - a.total)

    return {
      ...json,
      summary: {
        remotePorts,
        bubbleData,
        countryData,
        countryPortData,
      },
    }
  }

  /**
   * Get system logs for a device.
   */
  async getLogs(id: number, user: User, page: number = 1, limit: number = 50, search: string = '') {
    const device = await this.show(id, user)

    const service = this.protocol.resolve(device)
    return service.getLogs(device, page, limit, search)
  }

  /**
   * Manually trigger a heavy log for a device
   */
  async triggerHeavyLog(id: number, user: User) {
    const device = await this.show(id, user)

    // bypass the 15-minute check for manual trigger
    device.last_heavy_log_at = null
    await device.save()

    await this.heavyLogging.trigger(device, { reconstruction_error: 1200, anomaly_score: 0.9 })
    return { success: true }
  }
}
