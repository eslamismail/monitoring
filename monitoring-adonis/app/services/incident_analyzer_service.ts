import { inject } from '@adonisjs/core'

/**
 * Interface for the Forensic Data structure
 */
interface ForensicData {
  device_id: number
  device_name: string
  timestamp: string
  ai_context: {
    reconstruction_error: number
    anomaly_score: number
  }
  system_diagnostics: {
    source: string
    processes?: string | any[]
    system_logs?: any[]
    active_connections?: any[]
    security_logs?: any[]
    command_history?: any[]
    error?: string
  }
}

interface AnalysisResult {
  critical_alerts: string[]
  resource_summary: {
    total_ram_usage_mb: number
    memory_compression_mb: number
    browser_usage_mb: number
    browser_percentage: string
    high_resource_processes: Array<{ name: string; pid: string; mem_mb: number }>
  }
  process_correlations: {
    potential_leaks: string[]
    unresponsive_heavy_cpu: string[]
  }
  ai_validity: {
    reconstruction_error: number
    analysis_linkage: string
    retrain_recommendation: string
  }
  os_diagnostics: {
    agent_status: string
    critical_event_ids: number[]
  }
  security_analysis: {
    total_auth_events: number
    failed_logons: number
    successful_logons: number
    brute_force_detected: boolean
    failed_accounts: string[]
    failed_source_ips: string[]
  }
  root_cause_analysis: string
  final_recommendation: string
}

@inject()
export default class IncidentAnalyzerService {
  /**
   * Advanced analysis engine translating raw logs into a professional DevOps report.
   */
  public analyzeSystemIncident(data: ForensicData): AnalysisResult {
    const { ai_context, system_diagnostics, timestamp } = data

    const result: AnalysisResult = {
      critical_alerts: [],
      resource_summary: {
        total_ram_usage_mb: 0,
        memory_compression_mb: 0,
        browser_usage_mb: 0,
        browser_percentage: '0%',
        high_resource_processes: [],
      },
      process_correlations: {
        potential_leaks: [],
        unresponsive_heavy_cpu: [],
      },
      ai_validity: {
        reconstruction_error: ai_context?.reconstruction_error || 0,
        analysis_linkage: 'Normal',
        retrain_recommendation: 'No',
      },
      os_diagnostics: {
        agent_status: 'Healthy',
        critical_event_ids: [],
      },
      security_analysis: {
        total_auth_events: 0,
        failed_logons: 0,
        successful_logons: 0,
        brute_force_detected: false,
        failed_accounts: [],
        failed_source_ips: [],
      },
      root_cause_analysis: '',
      final_recommendation: '',
    }

    // --- 1. OS Diagnostics Layer ---
    if (system_diagnostics?.source?.includes('Local_win32')) {
      const logTime = new Date(timestamp).getTime()
      const now = new Date().getTime()
      if (now - logTime > 600000) {
        // 10 minutes stale
        result.os_diagnostics.agent_status = 'Potential Agent Hang / Stale Logs'
        result.critical_alerts.push('Agent may be hanging - Log timestamps are significantly old.')
      }
    }

    let logs: any = system_diagnostics?.system_logs || []
    if (logs && typeof logs === 'object' && !Array.isArray(logs) && logs.data) {
      logs = logs.data
    }
    if (!Array.isArray(logs)) {
      logs = []
    }

    const criticalIds = [1000, 7031, 1129, 5719]
    result.os_diagnostics.critical_event_ids = logs
      .filter((l: any) => criticalIds.includes(Number(l.Id || l.id)))
      .map((l: any) => Number(l.Id || l.id))

    if (
      result.os_diagnostics.critical_event_ids.includes(1129) ||
      result.os_diagnostics.critical_event_ids.includes(5719)
    ) {
      result.critical_alerts.push('Server is isolated from the Domain Controller.')
    }

    // --- 1b. Security / Authentication Analysis ---
    const securityLogs: any[] = Array.isArray(system_diagnostics?.security_logs)
      ? system_diagnostics!.security_logs!
      : []

    if (securityLogs.length > 0) {
      result.security_analysis.total_auth_events = securityLogs.length

      const failedLogonAccounts = new Set<string>()
      const failedSourceIps = new Set<string>()

      for (const log of securityLogs) {
        const eventId = log.id || log.Id || 0
        const message = log.message || log.Message || ''

        if (eventId === 4625) {
          // Failed logon
          result.security_analysis.failed_logons++

          // Extract account name from message
          const accountMatch = message.match(/Account Name:\s*(.+?)[\r\n]/i)
          if (accountMatch) {
            failedLogonAccounts.add(accountMatch[1].trim())
          }

          // Extract source IP from message
          const ipMatch = message.match(/Source Network Address:\s*(.+?)[\r\n]/i)
          if (ipMatch && ipMatch[1].trim() !== '-') {
            failedSourceIps.add(ipMatch[1].trim())
          }
        } else if (eventId === 4624) {
          // Successful logon
          result.security_analysis.successful_logons++
        }
      }

      result.security_analysis.failed_accounts = [...failedLogonAccounts]
      result.security_analysis.failed_source_ips = [...failedSourceIps]

      // Brute force detection: >5 failed logon attempts
      if (result.security_analysis.failed_logons > 5) {
        result.security_analysis.brute_force_detected = true
        result.critical_alerts.push(
          `Potential brute force attack detected: ${result.security_analysis.failed_logons} failed logon attempts from ${failedSourceIps.size} source(s).`
        )
      }
    }

    // --- 2. Memory & Process Layer ---
    const processesRaw = system_diagnostics?.processes
    const procMap = new Map<string, number>()
    let maxMemProcName = ''
    let maxMemVal = 0

    if (typeof processesRaw === 'string') {
      // Parse CSV tasklist
      const lines = processesRaw.split('\n').filter((l) => l.trim().length > 0)
      for (const line of lines) {
        if (line.includes('Image Name')) continue

        const parts = line.split('","').map((p) => p.replace(/"/g, ''))
        const name = parts[0] ? parts[0].trim() : ''
        const pid = parts[1] || 'N/A'
        const memStr = parts[4] ? parts[4].replace(/[^\d]/g, '') : '0'
        const memKb = Number.parseInt(memStr) || 0
        const memMb = Math.round(memKb / 1024)
        const status = parts[6] || '' // Status usually at index 6 in /v

        result.resource_summary.total_ram_usage_mb += memMb
        procMap.set(name, (procMap.get(name) || 0) + 1)

        if (name.toLowerCase().includes('memory compression')) {
          result.resource_summary.memory_compression_mb += memMb
        }

        if (
          name.toLowerCase().includes('chrome.exe') ||
          name.toLowerCase().includes('msedge.exe')
        ) {
          result.resource_summary.browser_usage_mb += memMb
        }

        if (memMb > 500) {
          result.resource_summary.high_resource_processes.push({ name, pid, mem_mb: memMb })
        }

        if (memMb > maxMemVal) {
          maxMemVal = memMb
          maxMemProcName = name
        }

        // CPU Correlation (tasklist /v contains CPU Time in index 7)
        const cpuTime = parts[7] || '0:00:00'
        if (
          (status.includes('Not Responding') || status.includes('Unknown')) &&
          cpuTime !== '0:00:00'
        ) {
          result.process_correlations.unresponsive_heavy_cpu.push(
            `${name} (PID: ${pid}, CPU: ${cpuTime})`
          )
        }
      }
    } else if (Array.isArray(processesRaw)) {
      // Handle JSON output (WinRM or Remote Agent)
      for (const proc of processesRaw) {
        // Robust property mapping for PascalCase (WinRM) and snake_case (Agent)
        const name = proc.Name || proc.name || 'unknown'
        const pid = (proc.ProcessId || proc.process_id || proc.pid || 'N/A').toString()
        const memMb = Math.round(proc.MemoryMB || proc.memory_mb || proc.memory || 0)
        const cpuPct = proc.CPU || proc.cpu_percent || proc.cpu || 0
        const status = proc.Status || proc.status || 'running'

        result.resource_summary.total_ram_usage_mb += memMb
        procMap.set(name, (procMap.get(name) || 0) + 1)

        if (memMb > 500) {
          result.resource_summary.high_resource_processes.push({ name, pid, mem_mb: memMb })
        }

        if (memMb > maxMemVal) {
          maxMemVal = memMb
          maxMemProcName = name
        }

        // Heavy CPU detection for JSON data
        if (cpuPct > 80 || (status.includes('Not Responding') && cpuPct > 10)) {
          result.process_correlations.unresponsive_heavy_cpu.push(
            `${name} (PID: ${pid}, CPU: ${cpuPct}%)`
          )
        }
      }
    }

    // Finalize Summaries
    if (result.resource_summary.total_ram_usage_mb > 0) {
      const pct =
        (result.resource_summary.browser_usage_mb / result.resource_summary.total_ram_usage_mb) *
        100
      result.resource_summary.browser_percentage = `${pct.toFixed(1)}%`
    }

    if (result.resource_summary.memory_compression_mb > 1024) {
      result.critical_alerts.push(
        'Memory Compression exceeded 1GB - System is in severe throttle state.'
      )
    }

    // Leak Detection
    for (const [name, count] of procMap.entries()) {
      if (count > 5) {
        result.process_correlations.potential_leaks.push(`${name} (Count: ${count})`)
      }
    }

    // --- 3. AI Correlation Layer ---
    const error = result.ai_validity.reconstruction_error
    if (error > 10) {
      result.ai_validity.analysis_linkage = `Anomaly caused by sharp drift in RAM consumption due to process ${
        maxMemProcName || 'unknown'
      }.`
      result.ai_validity.retrain_recommendation = 'Yes - Shift in process baseline detected.'
      result.critical_alerts.push(
        `AI Anomaly Critical: Reconstruction error ${error.toFixed(2)} indicates environment drift.`
      )
    }

    // --- 4. Synthesis (Root Cause & Recommendations) ---
    const isLeaking = result.process_correlations.potential_leaks.length > 0
    const isExhausted = result.resource_summary.total_ram_usage_mb > 8192 // Example 8GB threshold

    result.root_cause_analysis = `Analysis indicates ${
      isExhausted ? 'resource exhaustion' : 'unstable behavior'
    } due to ${maxMemProcName}. `
    if (isLeaking) {
      result.root_cause_analysis += `Potential process leak detected in (${result.process_correlations.potential_leaks.join(
        ', '
      )}). `
    }
    if (result.resource_summary.memory_compression_mb > 500) {
      result.root_cause_analysis +=
        'Windows is using aggressive memory compression, increasing CPU overhead and delaying response.'
    }
    if (result.security_analysis.brute_force_detected) {
      result.root_cause_analysis += ` Suspicious authentication activity detected with ${result.security_analysis.failed_logons} failed logon attempts.`
    }

    result.final_recommendation = `1. Terminate repetitive or hanging processes (${maxMemProcName}). 
2. Restart the Monitoring Agent to clear local cache.
3. ${
      result.ai_validity.retrain_recommendation.startsWith('Yes')
        ? 'Retrain AI model to adapt to the new process baseline.'
        : 'Consult DevOps team to review available memory limits.'
    }${
      result.security_analysis.brute_force_detected
        ? '\n4. Investigate failed logon attempts and consider blocking suspicious source IPs.'
        : ''
    }`

    return result
  }
}
