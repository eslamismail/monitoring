import { inject } from '@adonisjs/core'
import SnmpService from '#services/snmp_service'
import WinrmService from '#services/winrm_service'
import Device from '#models/device'
import { STANDARD_OIDS, MetricType } from '#models/metric'
import { CollectorResult, MetricCollector } from '#services/collectors/collector_interface'
import logger from '@adonisjs/core/services/logger'

interface DiskResult extends CollectorResult {
  identifier: string
}

@inject()
export default class DiskCollector implements MetricCollector {
  constructor(
    private snmp: SnmpService,
    private winrm: WinrmService
  ) {}

  getType(): string {
    return MetricType.DISK
  }

  supports(_device: Device): boolean {
    return true
  }

  /** Single-disk collect (orchestrator uses collectAll instead) */
  async collect(_device: Device): Promise<null> {
    return null
  }

  async collectAll(device: Device): Promise<DiskResult[]> {
    if (device.connectionType === 'winrm') {
      return this.winrm.getDiskUsage(device)
    }

    // Try UCD-SNMP dskTable first
    try {
      const paths = await this.snmp.walk(device, STANDARD_OIDS.dskPath)
      if (paths.length > 0) {
        const [percents, totals, used] = await Promise.all([
          this.snmp.walk(device, STANDARD_OIDS.dskPercent),
          this.snmp.walk(device, STANDARD_OIDS.dskTotal),
          this.snmp.walk(device, STANDARD_OIDS.dskUsed),
        ])

        return paths.map((path, i) => ({
          value: Number(percents[i] ?? 0),
          unit: '%',
          identifier: String(path),
          metadata: {
            total_kb: Number(totals[i] ?? 0),
            used_kb: Number(used[i] ?? 0),
            path: String(path),
          },
        }))
      }
    } catch (e: any) {
      logger.debug(`dskTable failed for device ${device.id}: ${e.message}`)
    }

    // Fallback: hrStorageTable
    try {
      const descriptions = await this.snmp.walk(device, STANDARD_OIDS.hrStorageDescr)
      const sizes = await this.snmp.walk(device, STANDARD_OIDS.hrStorageSize)
      const usedArr = await this.snmp.walk(device, STANDARD_OIDS.hrStorageUsed)

      const results: DiskResult[] = []
      for (const [i, description] of descriptions.entries()) {
        const desc = String(description ?? '')
        const totalBlocks = Number(sizes[i] ?? 0)
        const usedBlocks = Number(usedArr[i] ?? 0)
        if (totalBlocks === 0) continue
        // Only include actual disk partitions (filter fixed disks)
        if (!desc.startsWith('/') && !desc.match(/^[A-Z]:\\/)) continue

        const pct = (usedBlocks / totalBlocks) * 100
        results.push({
          value: Math.round(pct * 100) / 100,
          unit: '%',
          identifier: desc,
          metadata: {
            total_blocks: totalBlocks,
            used_blocks: usedBlocks,
            path: desc,
          },
        })
      }
      return results
    } catch (e: any) {
      logger.debug(`hrStorageTable fallback failed for device ${device.id}: ${e.message}`)
    }

    return []
  }
}
