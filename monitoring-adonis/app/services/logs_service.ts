import fs from 'node:fs'
import readline from 'node:readline'
import app from '@adonisjs/core/services/app'

export interface LogEntry {
  id: number
  time: number
  level: string
  message: string
  context: Record<string, any>
}

export interface LogsQuery {
  page: number
  perPage: number
  search: string
  level?: string
}

export interface PaginatedLogs {
  data: LogEntry[]
  meta: {
    total: number
    current_page: number
    per_page: number
    last_page: number
  }
}

export default class LogsService {
  private mapPinoLevel(level: number): string {
    switch (level) {
      case 60:
        return 'fatal'
      case 50:
        return 'error'
      case 40:
        return 'warning'
      case 20:
      case 10:
        return 'debug'
      default:
        return 'info'
    }
  }

  async getLogs(query: LogsQuery): Promise<PaginatedLogs> {
    const { page, perPage, search, level } = query
    const logPath = app.tmpPath('app.log')

    if (!fs.existsSync(logPath)) {
      return {
        data: [],
        meta: { total: 0, current_page: page, per_page: perPage, last_page: 0 },
      }
    }

    const allLogs: LogEntry[] = []
    const fileStream = fs.createReadStream(logPath)
    const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity })

    let lineIndex = 0
    for await (const line of rl) {
      if (!line.trim()) continue

      try {
        const parsed = JSON.parse(line)
        const levelString = this.mapPinoLevel(parsed.level)

        if (level && levelString !== level) continue
        if (search && !(parsed.msg || '').toLowerCase().includes(search)) continue

        allLogs.push({
          id: ++lineIndex,
          time: parsed.time,
          level: levelString,
          message: parsed.msg || '',
          context: { ...parsed },
        })
      } catch {
        if (search && !line.toLowerCase().includes(search)) continue
        if (level && level !== 'info') continue

        allLogs.push({
          id: ++lineIndex,
          time: Date.now(),
          level: 'info',
          message: line,
          context: {},
        })
      }
    }

    allLogs.sort((a, b) => b.time - a.time)

    const total = allLogs.length
    const lastPage = Math.ceil(total / perPage)
    const start = (page - 1) * perPage

    return {
      data: allLogs.slice(start, start + perPage),
      meta: { total, current_page: page, per_page: perPage, last_page: lastPage },
    }
  }

  clearLogs(): void {
    const logPath = app.tmpPath('app.log')
    if (fs.existsSync(logPath)) {
      fs.unlinkSync(logPath)
    }
  }
}
