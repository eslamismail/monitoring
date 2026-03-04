import { HttpContext } from '@adonisjs/core/http'
import fs from 'node:fs'
import app from '@adonisjs/core/services/app'
import readline from 'node:readline'

export default class LogsController {
  /**
   * Reads and parses the Pino JSON log file
   */
  async index({ response }: HttpContext) {
    const logPath = app.tmpPath('app.log')

    // Check if log file exists
    if (!fs.existsSync(logPath)) {
      return response.ok({ logs: [] })
    }

    const logs: any[] = []

    // Read the log file line by line
    const fileStream = fs.createReadStream(logPath)
    const rl = readline.createInterface({
      input: fileStream,
      crlfDelay: Infinity,
    })

    for await (const line of rl) {
      if (!line.trim()) continue
      try {
        const parsedLog = JSON.parse(line)
        // Map Pino log levels to strings
        let levelString = 'info'
        switch (parsedLog.level) {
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

        // Add additional formatting to make it easier for the frontend
        logs.push({
          id: logs.length + 1,
          time: parsedLog.time,
          level: levelString,
          message: parsedLog.msg || '',
          context: { ...parsedLog },
        })
      } catch (err) {
        // If it's not JSON, push it as generic string
        logs.push({
          id: logs.length + 1,
          time: Date.now(),
          level: 'info',
          message: line,
          context: {},
        })
      }
    }

    // Return the latest logs first
    return response.ok({ logs: logs.reverse() })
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
