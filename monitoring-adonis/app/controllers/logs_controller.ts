import { HttpContext } from '@adonisjs/core/http'
import fs from 'node:fs'
import app from '@adonisjs/core/services/app'
import readline from 'node:readline'

export default class LogsController {
  /**
   * Reads and parses the Pino JSON log file
   */
  async index({ request, response }: HttpContext) {
    const page = request.input('page', 1)
    const perPage = request.input('perPage', 50)
    const search = request.input('search', '').toLowerCase()
    const level = request.input('level')

    const logPath = app.tmpPath('app.log')

    // Check if log file exists
    if (!fs.existsSync(logPath)) {
      return response.ok({
        data: [],
        meta: {
          total: 0,
          page,
          perPage,
          lastPage: 0,
        },
      })
    }

    const allLogs: any[] = []

    // Read the log file line by line
    const fileStream = fs.createReadStream(logPath)
    const rl = readline.createInterface({
      input: fileStream,
      crlfDelay: Infinity,
    })

    let lineIndex = 0
    for await (const line of rl) {
      if (!line.trim()) continue
      try {
        const parsedLog = JSON.parse(line)

        // Map Pino log levels to strings
        let levelString = 'info'
        switch (parsedLog.level) {
          case 60:
            levelString = 'fatal'
            break
          case 50:
            levelString = 'error'
            break
          case 40:
            levelString = 'warning'
            break
          case 30:
          default:
            levelString = 'info'
            break
          case 20:
          case 10:
            levelString = 'debug'
            break
        }

        // Apply filters
        if (level && levelString !== level) continue
        if (search && !(parsedLog.msg || '').toLowerCase().includes(search)) continue

        allLogs.push({
          id: ++lineIndex,
          time: parsedLog.time,
          level: levelString,
          message: parsedLog.msg || '',
          context: { ...parsedLog },
        })
      } catch (err) {
        // If it's not JSON, push it as generic string if it matches search
        const message = line
        if (search && !message.toLowerCase().includes(search)) continue
        if (level && level !== 'info') continue // Non-JSON logs are treated as info

        allLogs.push({
          id: ++lineIndex,
          time: Date.now(),
          level: 'info',
          message: line,
          context: {},
        })
      }
    }

    // Sort by latest first
    allLogs.sort((a, b) => b.time - a.time)

    // Manual pagination
    const total = allLogs.length
    const lastPage = Math.ceil(total / perPage)
    const start = (page - 1) * perPage
    const paginatedLogs = allLogs.slice(start, start + perPage)

    return response.ok({
      data: paginatedLogs,
      meta: {
        total,
        page,
        perPage,
        lastPage,
      },
    })
  }

  /**
   * Deletes the log file
   */
  async destroy({ response }: HttpContext) {
    const logPath = app.tmpPath('app.log')
    if (fs.existsSync(logPath)) {
      try {
        fs.unlinkSync(logPath)
      } catch (error) {
        return response.internalServerError({ message: 'Failed to clear logs' })
      }
    }
    return response.ok({ message: 'Logs cleared successfully' })
  }
}
