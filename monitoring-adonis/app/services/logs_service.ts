import fs from 'node:fs'
import readline from 'node:readline'
import { join } from 'node:path'
import app from '@adonisjs/core/services/app'
import env from '#start/env'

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

  private getLogDirectory(): string {
    const storagePath = env.get('STORAGE_PATH', app.tmpPath())
    return app.makePath(storagePath, 'logs', 'system')
  }

  private getLogFiles(): string[] {
    const dir = this.getLogDirectory()
    if (!fs.existsSync(dir)) return []

    return fs
      .readdirSync(dir)
      .filter((file) => file.startsWith('app') && file.endsWith('.log'))
      .map((file) => join(dir, file))
      .sort((a, b) => {
        // Sort by creation time (or filename if date is in it)
        return fs.statSync(b).mtime.getTime() - fs.statSync(a).mtime.getTime()
      })
  }

  async getLogs(query: LogsQuery): Promise<PaginatedLogs> {
    const { page, perPage, search, level } = query
    const logFiles = this.getLogFiles()

    if (logFiles.length === 0) {
      return {
        data: [],
        meta: { total: 0, current_page: page, per_page: perPage, last_page: 0 },
      }
    }

    const allLogs: LogEntry[] = []
    let globalIndex = 0

    // To be efficient, we could only read the most recent files,
    // but for now let's read all to ensure search/filter works correctly.
    for (const logPath of logFiles) {
      const fileStream = fs.createReadStream(logPath)
      const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity })

      for await (const line of rl) {
        if (!line.trim()) continue

        try {
          const parsed = JSON.parse(line)
          const levelString = this.mapPinoLevel(parsed.level)

          if (level && levelString !== level) continue
          if (search && !(parsed.msg || '').toLowerCase().includes(search)) continue

          allLogs.push({
            id: ++globalIndex,
            time: parsed.time,
            level: levelString,
            message: parsed.msg || '',
            context: { ...parsed },
          })
        } catch {
          if (search && !line.toLowerCase().includes(search)) continue
          if (level && level !== 'info') continue

          allLogs.push({
            id: ++globalIndex,
            time: Date.now(),
            level: 'info',
            message: line,
            context: {},
          })
        }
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
    const dir = this.getLogDirectory()
    if (!fs.existsSync(dir)) return

    const files = fs
      .readdirSync(dir)
      .filter((file) => file.startsWith('app') && file.endsWith('.log'))
      .map((file) => ({
        name: file,
        path: join(dir, file),
        mtime: fs.statSync(join(dir, file)).mtime.getTime(),
      }))

    if (files.length === 0) return

    // Find the most recently modified file (likely the current active log)
    const latestFile = files.reduce((prev, current) =>
      prev.mtime > current.mtime ? prev : current
    )

    for (const file of files) {
      if (file.name === latestFile.name) {
        // Clear current file
        fs.truncateSync(file.path, 0)
      } else {
        // Remove old rotated files
        try {
          fs.unlinkSync(file.path)
        } catch {
          // Fallback to truncate if file is locked
          fs.truncateSync(file.path, 0)
        }
      }
    }
  }
}
