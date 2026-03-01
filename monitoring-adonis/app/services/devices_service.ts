// HMR Kick
import { inject } from '@adonisjs/core'
import Device from '#models/device'
import Metric from '#models/metric'
import Incident from '#models/incident'
import DeviceGroup from '#models/device_group'
import SnmpService from '#services/snmp_service'
import WinrmService from '#services/winrm_service'
import MetricCollectorService from '#services/metric_collector_service'
import db from '@adonisjs/lucid/services/db'

@inject()
export default class DevicesService {
  constructor(
    private snmpService: SnmpService,
    private winrmService: WinrmService,
    private collectorService: MetricCollectorService
  ) {}

  async findAll(query: {
    search?: string
    status?: string
    group?: string
    page?: number
    limit?: number
  }) {
    const page = query.page || 1
    const limit = query.limit || 15

    const qb = Device.query()
      .preload('group')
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

    return qb.orderBy('name', 'asc').paginate(page, limit)
  }

  async findOne(id: number) {
    const device = await Device.query()
      .where('id', id)
      .preload('group')
      .preload('alerts')
      .preload('customOids')
      .firstOrFail()
    return device
  }

  async getShowData(id: number) {
    const device = await this.findOne(id)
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
        timestamp: m.collectedAt.toMillis(),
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

    return { device, metrics, latestMetrics, incidents }
  }

  async getLatestMetrics(device: Device): Promise<Record<string, any>> {
    const rows = await Metric.query()
      .where('device_id', device.id)
      .whereIn('id', (query) => {
        query
          .from('metrics')
          .groupBy('metric_type', 'identifier')
          .select(db.raw('MAX(id)'))
          .where('device_id', device.id)
      })
      .select('metric_type', 'value', 'unit', 'identifier', 'collected_at', 'metadata')

    const result: Record<string, any> = {}
    for (const m of rows) {
      const data = {
        value: m.value,
        unit: m.unit,
        timestamp: m.collectedAt.toMillis(),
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

  async create(data: any, userId: number) {
    const device = await Device.create({
      ...data,
      userId,
      status: 'unknown' as any,
    })

    if (data.custom_oids && Array.isArray(data.custom_oids)) {
      await device.related('customOids').createMany(data.custom_oids)
    }

    // Attempt initial name sync
    try {
      const info =
        device.connectionType === 'winrm'
          ? await this.winrmService.getSystemInfo(device)
          : await this.snmpService.getSystemInfo(device)

      if (info.sysName || info.sysDescr) {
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

    return this.findOne(device.id)
  }

  async update(id: number, data: any) {
    const device = await this.findOne(id)
    device.merge(data)
    await device.save()

    if (data.custom_oids && Array.isArray(data.custom_oids)) {
      await device.related('customOids').query().delete()
      await device.related('customOids').createMany(data.custom_oids)
    }

    try {
      const info =
        device.connectionType === 'winrm'
          ? await this.winrmService.getSystemInfo(device)
          : await this.snmpService.getSystemInfo(device)

      if (info.sysName || info.sysDescr) {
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

    return this.findOne(id)
  }

  async remove(id: number) {
    const device = await this.findOne(id)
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
    }

    const tempDevice = new Device()
    tempDevice.merge(mapped)

    if (tempDevice.connectionType === 'winrm') {
      return this.winrmService.testConnection(tempDevice)
    }

    const result = await this.snmpService.testConnection(tempDevice)
    if (result.success) {
      const info = await this.snmpService.getSystemInfo(tempDevice)
      return { ...result, system_info: info }
    }
    return result
  }

  async poll(id: number) {
    const device = await this.findOne(id)
    await this.collectorService.collectForDevice(device)
  }

  async getMetrics(id: number, limit?: number, hours: number = 24, minutes?: number) {
    let timeAgo: Date
    if (minutes) {
      timeAgo = new Date(Date.now() - minutes * 60 * 1000)
    } else {
      timeAgo = new Date(Date.now() - hours * 60 * 60 * 1000)
    }

    let qb = Metric.query()
      .where('device_id', id)
      .where('collected_at', '>=', timeAgo)
      .orderBy('collected_at', 'desc')

    if (limit) {
      qb = qb.limit(limit * 5)
    }

    const rawMetrics = await qb

    const metrics: Record<string, any[]> = {}
    for (const m of rawMetrics.reverse()) {
      if (!metrics[m.metricType]) metrics[m.metricType] = []
      metrics[m.metricType].push({
        value: Number(m.value),
        timestamp: m.collectedAt.toMillis(),
        identifier: m.identifier,
      })
    }

    const device = await this.findOne(id)
    const latest = await this.getLatestMetrics(device)

    return { ...metrics, latest }
  }

  async getProcesses(id: number) {
    const device = await this.findOne(id)
    if (device.connectionType === 'winrm') {
      return this.winrmService.getProcesses(device)
    }
    return this.snmpService.getProcesses(device)
  }

  async getGroups() {
    return DeviceGroup.query().orderBy('name', 'asc')
  }

  async getMetricsHistory(
    id: number,
    query: { page?: number; limit?: number; metric_type?: string; hours?: number }
  ) {
    const page = query.page || 1
    const limit = query.limit || 25
    const hours = query.hours || 24
    const since = new Date(Date.now() - hours * 60 * 60 * 1000)

    const qb = Metric.query()
      .where('device_id', id)
      .where('collected_at', '>=', since)
      .whereNotIn('metric_type', ['offline'])

    if (query.metric_type) {
      qb.where('metric_type', query.metric_type)
    }

    const result = await qb.orderBy('collected_at', 'desc').paginate(page, limit)

    return result
  }
}
