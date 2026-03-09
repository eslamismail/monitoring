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
    error?: string
  }
}

interface AnalysisResult {
  Critical_Alerts: string[]
  Resource_Summary: {
    Total_RAM_Usage_MB: number
    Memory_Compression_MB: number
    Browser_Usage_MB: number
    Browser_Percentage: string
    High_Resource_Processes: Array<{ name: string; pid: string; mem_mb: number }>
  }
  Process_Correlations: {
    Potential_Leaks: string[]
    Unresponsive_Heavy_CPU: string[]
  }
  AI_Validity: {
    Reconstruction_Error: number
    Analysis_Linkage: string
    Retrain_Recommendation: string
  }
  OS_Diagnostics: {
    Agent_Status: string
    Critical_Event_IDs: number[]
  }
  Root_Cause_Analysis: string
  Final_Recommendation: string
}

@inject()
export default class IncidentAnalyzerService {
  /**
   * Advanced analysis engine translating raw logs into a professional DevOps report.
   */
  public analyzeSystemIncident(data: ForensicData): AnalysisResult {
    const { ai_context, system_diagnostics, timestamp } = data

    const result: AnalysisResult = {
      Critical_Alerts: [],
      Resource_Summary: {
        Total_RAM_Usage_MB: 0,
        Memory_Compression_MB: 0,
        Browser_Usage_MB: 0,
        Browser_Percentage: '0%',
        High_Resource_Processes: [],
      },
      Process_Correlations: {
        Potential_Leaks: [],
        Unresponsive_Heavy_CPU: [],
      },
      AI_Validity: {
        Reconstruction_Error: ai_context?.reconstruction_error || 0,
        Analysis_Linkage: 'Normal',
        Retrain_Recommendation: 'No',
      },
      OS_Diagnostics: {
        Agent_Status: 'Healthy',
        Critical_Event_IDs: [],
      },
      Root_Cause_Analysis: '',
      Final_Recommendation: '',
    }

    // --- 1. OS Diagnostics Layer ---
    if (system_diagnostics?.source?.includes('Local_win32')) {
      const logTime = new Date(timestamp).getTime()
      const now = new Date().getTime()
      if (now - logTime > 600000) {
        // 10 minutes stale
        result.OS_Diagnostics.Agent_Status = 'Potential Agent Hang / Stale Logs'
        result.Critical_Alerts.push('Agent may be hanging - Log timestamps are significantly old.')
      }
    }

    const logs = system_diagnostics?.system_logs || []
    const criticalIds = [1000, 7031, 1129, 5719]
    result.OS_Diagnostics.Critical_Event_IDs = logs
      .filter((l: any) => criticalIds.includes(l.Id))
      .map((l: any) => l.Id)

    if (
      result.OS_Diagnostics.Critical_Event_IDs.includes(1129) ||
      result.OS_Diagnostics.Critical_Event_IDs.includes(5719)
    ) {
      result.Critical_Alerts.push('Server is isolated from the Domain Controller.')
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
        const memKb = parseInt(memStr) || 0
        const memMb = Math.round(memKb / 1024)
        const status = parts[6] || '' // Status usually at index 6 in /v

        result.Resource_Summary.Total_RAM_Usage_MB += memMb
        procMap.set(name, (procMap.get(name) || 0) + 1)

        if (name.toLowerCase().includes('memory compression')) {
          result.Resource_Summary.Memory_Compression_MB += memMb
        }

        if (
          name.toLowerCase().includes('chrome.exe') ||
          name.toLowerCase().includes('msedge.exe')
        ) {
          result.Resource_Summary.Browser_Usage_MB += memMb
        }

        if (memMb > 500) {
          result.Resource_Summary.High_Resource_Processes.push({ name, pid, mem_mb: memMb })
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
          result.Process_Correlations.Unresponsive_Heavy_CPU.push(
            `${name} (PID: ${pid}, CPU: ${cpuTime})`
          )
        }
      }
    } else if (Array.isArray(processesRaw)) {
      // Handle JSON output (WinRM)
      for (const proc of processesRaw) {
        const name = proc.Name || ''
        const pid = proc.ProcessId?.toString() || 'N/A'
        const memMb = Math.round(proc.MemoryMB || 0)

        result.Resource_Summary.Total_RAM_Usage_MB += memMb
        procMap.set(name, (procMap.get(name) || 0) + 1)

        if (memMb > 500) {
          result.Resource_Summary.High_Resource_Processes.push({ name, pid, mem_mb: memMb })
        }

        if (memMb > maxMemVal) {
          maxMemVal = memMb
          maxMemProcName = name
        }
      }
    }

    // Finalize Summaries
    if (result.Resource_Summary.Total_RAM_Usage_MB > 0) {
      const pct =
        (result.Resource_Summary.Browser_Usage_MB / result.Resource_Summary.Total_RAM_Usage_MB) *
        100
      result.Resource_Summary.Browser_Percentage = `${pct.toFixed(1)}%`
    }

    if (result.Resource_Summary.Memory_Compression_MB > 1024) {
      result.Critical_Alerts.push(
        'Memory Compression exceeded 1GB - System is in severe throttle state.'
      )
    }

    // Leak Detection
    for (const [name, count] of procMap.entries()) {
      if (count > 5) {
        result.Process_Correlations.Potential_Leaks.push(`${name} (Count: ${count})`)
      }
    }

    // --- 3. AI Correlation Layer ---
    const error = result.AI_Validity.Reconstruction_Error
    if (error > 10) {
      result.AI_Validity.Analysis_Linkage = `Anomaly caused by sharp drift in RAM consumption due to process ${
        maxMemProcName || 'unknown'
      }.`
      result.AI_Validity.Retrain_Recommendation = 'Yes - Shift in process baseline detected.'
      result.Critical_Alerts.push(
        `AI Anomaly Critical: Reconstruction error ${error.toFixed(2)} indicates environment drift.`
      )
    }

    // --- 4. Synthesis (Root Cause & Recommendations) ---
    const isLeaking = result.Process_Correlations.Potential_Leaks.length > 0
    const isExhausted = result.Resource_Summary.Total_RAM_Usage_MB > 8192 // Example 8GB threshold

    result.Root_Cause_Analysis = `Analysis indicates ${
      isExhausted ? 'resource exhaustion' : 'unstable behavior'
    } due to ${maxMemProcName}. `
    if (isLeaking) {
      result.Root_Cause_Analysis += `Potential process leak detected in (${result.Process_Correlations.Potential_Leaks.join(
        ', '
      )}). `
    }
    if (result.Resource_Summary.Memory_Compression_MB > 500) {
      result.Root_Cause_Analysis +=
        'Windows is using aggressive memory compression, increasing CPU overhead and delaying response.'
    }

    result.Final_Recommendation = `1. Terminate repetitive or hanging processes (${maxMemProcName}). 
2. Restart the Monitoring Agent to clear local cache.
3. ${
      result.AI_Validity.Retrain_Recommendation.startsWith('Yes')
        ? 'Retrain AI model to adapt to the new process baseline.'
        : 'Consult DevOps team to review available memory limits.'
    }`

    return result
  }
}
