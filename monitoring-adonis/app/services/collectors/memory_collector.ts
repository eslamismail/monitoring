import { inject } from '@adonisjs/core'
import SnmpService from '#services/snmp_service'
import WinrmService from '#services/winrm_service'
import Device from '#models/device'
import { STANDARD_OIDS, MetricType } from '#models/metric'
import { CollectorResult, MetricCollector } from '#services/collectors/collector_interface'
import logger from '@adonisjs/core/services/logger'

@inject()
export default class MemoryCollector implements MetricCollector {
  constructor(
    private snmp: SnmpService,
    private winrm: WinrmService
  ) {}

  getType(): string {
    return MetricType.MEMORY
  }

  supports(_device: Device): boolean {
    return true
  }

  async collect(device: Device): Promise<CollectorResult | null> {
    if (device.connectionType === 'winrm') {
      const result = await this.winrm.getMemoryUsage(device)
      return result ? { value: result.value, unit: result.unit, metadata: result.metadata } : null
    }

    try {
      const [totalReal, availReal] = await Promise.all([
        this.snmp.get(device, STANDARD_OIDS.memTotalReal),
        this.snmp.get(device, STANDARD_OIDS.memAvailReal),
      ])

      if (totalReal && availReal && Number(totalReal) > 0) {
        const usedPercent = ((Number(totalReal) - Number(availReal)) / Number(totalReal)) * 100
        return {
          value: Math.round(usedPercent * 100) / 100,
          unit: '%',
          metadata: {
            total_kb: Number(totalReal),
            avail_kb: Number(availReal),
            used_kb: Number(totalReal) - Number(availReal),
          },
        }
      }
    } catch (e: any) {
      logger.debug(`UCD-SNMP memory failed for device ${device.id}: ${e.message}`)
    }

    // Fallback 1: hrStorageTable (HOST-RESOURCES-MIB)
    try {
      const types = await this.snmp.walk(device, STANDARD_OIDS.hrStorageType)
      const sizes = await this.snmp.walk(device, STANDARD_OIDS.hrStorageSize)
      const usedArr = await this.snmp.walk(device, STANDARD_OIDS.hrStorageUsed)

      for (const [i, storageType] of types.entries()) {
        // .1.3.6.1.2.1.25.2.1.2 is hrStorageRam
        if (String(storageType).includes('1.3.6.1.2.1.25.2.1.2')) {
          const totalBlocks = Number(sizes[i] ?? 0)
          const usedBlocks = Number(usedArr[i] ?? 0)
          if (totalBlocks > 0) {
            const pct = (usedBlocks / totalBlocks) * 100
            return {
              value: Math.round(pct * 100) / 100,
              unit: '%',
              metadata: {
                total_blocks: totalBlocks,
                used_blocks: usedBlocks,
              },
            }
          }
        }
      }
    } catch (e: any) {
      logger.debug(`hrStorageTable fallback failed for device ${device.id}: ${e.message}`)
    }

    // Fallback 2: hrMemorySize
    try {
      const total = await this.snmp.get(device, STANDARD_OIDS.hrMemorySize)
      if (total) {
        return {
          value: 0,
          unit: '%',
          metadata: { total_kb: Number(total) },
        }
      }
    } catch (e: any) {
      logger.debug(`hrMemorySize fallback failed: ${e.message}`)
    }

    return null
  }
}
