// HMR Kick
import { inject } from '@adonisjs/core'
import Device from '#models/device'
import SnmpService from '#services/snmp_service'
import WinrmService from '#services/winrm_service'
import AgentService from '#services/agent_service'
import MetricCollectorService from '#services/metric_collector_service'
import db from '@adonisjs/lucid/services/db'

@inject()
export default class DevicesService {
  constructor(
    private snmpService: SnmpService,
    private winrmService: WinrmService,
    private agentService: AgentService,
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

    const { default: DeviceModel } = await import('#models/device')
    const qb = DeviceModel.query()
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
      const { default: MetricModel } = await import('#models/metric')
      const uptimes = await MetricModel.query()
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

      // Attach to device extras or a virtual property if desired,
      // but simpler to just map the JSON output if possible.
      // For now, let's just append it to the data objects.
      for (const device of result) {
        device.$extras.uptime = uptimeMap[device.id] || null
      }
    }

    return result
  }

  async findOne(id: number) {
    const { default: DeviceModel } = await import('#models/device')
    const device = await DeviceModel.query()
      .where('id', id)
      .preload('group')
      .preload('alerts')
      .preload('customOids')
      .preload('spec')
      .firstOrFail()
    return device
  }

  async getShowData(id: number) {
    const device = await this.findOne(id)
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000)

    const { default: MetricModel } = await import('#models/metric')
    const rawMetrics = await MetricModel.query()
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
    const { default: IncidentModel } = await import('#models/incident')
    const incidents = await IncidentModel.query()
      .where('device_id', id)
      .preload('alert')
      .orderBy('triggered_at', 'desc')
      .limit(10)

    // Trigger background collection
    this.collectorService.collectForDevice(device).catch(() => {})

    return { device, metrics, latestMetrics, incidents }
  }

  async getLatestMetrics(device: Device): Promise<Record<string, any>> {
    const { default: MetricModel } = await import('#models/metric')
    const latestBatches = await db
      .from('metrics')
      .where('device_id', device.id)
      .groupBy('metric_type')
      .select('metric_type')
      .select(db.raw('MAX(collected_at) as latest_ts'))

    if (latestBatches.length === 0) return {}

    const rows = await MetricModel.query()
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
    const { default: DeviceModel } = await import('#models/device')
    const device = await DeviceModel.create({
      ...mappedData,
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
          : device.connectionType === 'local_agent'
            ? await this.agentService.getSystemInfo(device)
            : await this.snmpService.getSystemInfo(device)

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

    return this.findOne(device.id)
  }

  async update(id: number, data: any) {
    const mappedData = this.mapDataToCamelCase(data)
    const device = await this.findOne(id)
    device.merge(mappedData)
    await device.save()

    if (data.custom_oids && Array.isArray(data.custom_oids)) {
      await device.related('customOids').query().delete()
      await device.related('customOids').createMany(data.custom_oids)
    }

    try {
      const info =
        device.connectionType === 'winrm'
          ? await this.winrmService.getSystemInfo(device)
          : device.connectionType === 'local_agent'
            ? await this.agentService.getSystemInfo(device)
            : await this.snmpService.getSystemInfo(device)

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
      agentPort: Number(data.agent_port ?? data.agentPort ?? 3001),
      agentToken: data.agent_token || data.agentToken || '',
      agentUseHttps: Boolean(data.agent_use_https ?? data.agentUseHttps),
    }

    const { default: DeviceModel } = await import('#models/device')
    const tempDevice = new DeviceModel()
    tempDevice.merge(mapped)

    if (tempDevice.connectionType === 'winrm') {
      return this.winrmService.testConnection(tempDevice)
    }

    if (tempDevice.connectionType === 'local_agent') {
      const info = await this.agentService.getSystemInfo(tempDevice)
      if (info) {
        return { success: true, message: 'Connected to Agent', system_info: info }
      }
      return { success: false, message: 'Failed to connect to Agent' }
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

    const { default: MetricModel } = await import('#models/metric')
    let qb = MetricModel.query()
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
    if (device.connectionType === 'local_agent') {
      // For local agent we could fetch via AgentService if implemented
      // But let's check if AgentService has getProcesses
      return (this.agentService as any).getProcesses?.(device) || []
    }
    return this.snmpService.getProcesses(device)
  }

  async getGroups() {
    const { default: DeviceGroupModel } = await import('#models/device_group')
    return DeviceGroupModel.query().orderBy('name', 'asc')
  }

  async getMetricsHistory(
    id: number,
    query: { page?: number; limit?: number; metric_type?: string; hours?: number }
  ) {
    const page = query.page || 1
    const limit = query.limit || 25
    const hours = query.hours || 24
    const since = new Date(Date.now() - hours * 60 * 60 * 1000)

    const { default: MetricModel } = await import('#models/metric')
    const qb = MetricModel.query()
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
