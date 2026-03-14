import { inject } from '@adonisjs/core'
import Device from '#models/device'
import SnmpService from '#services/snmp_service'
import WinrmService from '#services/winrm_service'
import AgentService from '#services/agent_service'
import { DeviceProtocolService } from '#services/collectors/collector_interface'

/**
 * Centralized protocol resolver.
 *
 * Replaces the duplicated `getService(device)` pattern that was
 * scattered across every collector and several top-level services.
 * All protocol-routing decisions now live in this single class.
 */
@inject()
export default class ProtocolResolver {
  constructor(
    private snmp: SnmpService,
    private winrm: WinrmService,
    private agent: AgentService
  ) {}

  /**
   * Return the correct protocol service for the given device,
   * based on its `connection_type`.
   */
  resolve(device: Device): DeviceProtocolService {
    switch (device.connection_type) {
      case 'winrm':
        return this.winrm
      case 'local_agent':
        return this.agent
      default:
        return this.snmp
    }
  }

  /** Convenience getters when the caller needs the concrete type. */
  get snmpService(): SnmpService {
    return this.snmp
  }
  get winrmService(): WinrmService {
    return this.winrm
  }
  get agentService(): AgentService {
    return this.agent
  }
}
