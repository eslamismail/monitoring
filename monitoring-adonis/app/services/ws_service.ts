import { Server } from 'socket.io'
import server from '@adonisjs/core/services/server'
import User from '#models/user'
import Device from '#models/device'
import { Secret } from '@adonisjs/core/helpers'
import env from '#start/env'
import logger from '@adonisjs/core/services/logger'
import app from '@adonisjs/core/services/app'
import fs from 'node:fs'
import DockerService from '#services/docker_service'
import UserSocket from '#models/user_socket'

function resolveSocketCors(): boolean | string | string[] {
  const raw = env.get('SOCKET_CORS_ORIGINS')
  if (raw?.trim()) {
    const origins = raw
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean)
    if (origins.length === 0) return true
    return origins.length === 1 ? origins[0]! : origins
  }
  if (env.get('NODE_ENV') === 'production') {
    logger.warn(
      '[WsService] SOCKET_CORS_ORIGINS is not set; allowing any origin for Socket.IO. Set SOCKET_CORS_ORIGINS in production.'
    )
  }
  return true
}

async function isRoomJoinAllowed(user: User, room: string): Promise<boolean> {
  if (!room || typeof room !== 'string') return false

  const userRoom = `user:${user.id}`
  if (room === userRoom) {
    return true
  }

  if (room === 'admin:logs') {
    return true
  }

  const deviceMatch = /^device\.(\d+)$/.exec(room)
  if (deviceMatch) {
    const deviceId = Number.parseInt(deviceMatch[1]!, 10)
    const owned = await Device.query().where('id', deviceId).where('user_id', user.id).first()
    return !!owned
  }

  return false
}

class WsService {
  public io: Server | undefined

  /**
   * Targets a specific room or user for emission.
   * If a number or User model is provided, it targets the "user:{id}" room.
   */
  public to(target: string | number | User) {
    if (!this.io) return undefined

    if (typeof target === 'string') {
      return this.io.to(target)
    }

    const userId = typeof target === 'number' ? target : target.id
    return this.io.to(`user:${userId}`)
  }

  /**
   * Explicitly targets a user by ID or model.
   */
  public toUser(user: number | string | User) {
    const id = typeof user === 'object' ? user.id : user
    return this.to(`user:${id}`)
  }
  private dockerPollers = new Map<number, NodeJS.Timeout>()
  private logPoller?: NodeJS.Timeout
  private lastLogSize = 0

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

  public boot() {
    if (this.io) {
      return
    }

    this.io = new Server(server.getNodeServer(), {
      cors: {
        origin: resolveSocketCors(),
        methods: ['GET', 'POST'],
      },
      transports: ['websocket', 'polling'],
      pingInterval: 25000, // Send ping every 25 seconds to keep proxies (like Nginx) alive
      pingTimeout: 60000, // Wait 60 seconds for a pong to tolerate event loop delays during heavy tasks
      connectionStateRecovery: {
        maxDisconnectionDuration: 2 * 60 * 1000,
        skipMiddlewares: true,
      },
    })

    this.io.use(async (socket, next) => {
      try {
        let token = socket.handshake.auth.token as string | undefined
        if (!token) {
          const authHeader = socket.handshake.headers.authorization
          if (authHeader?.startsWith('Bearer ')) {
            token = authHeader.substring(7)
          }
        }

        if (!token) {
          return next(new Error('Authentication failed: Token missing'))
        }

        const parsedToken = await User.accessTokens.verify(new Secret(token))
        if (!parsedToken) {
          return next(new Error('Authentication failed: Invalid token'))
        }

        const user = await User.find(parsedToken.tokenableId)
        if (!user) {
          return next(new Error('Authentication failed: User not found'))
        }

        socket.data.user = user
        next()
      } catch (error) {
        logger.error({ err: error }, 'Socket authentication error')
        next(new Error('Authentication failed: Server error'))
      }
    })

    this.io.on('connection', async (socket) => {
      const user = socket.data.user as User
      logger.info(`Client connected: ${socket.id} (User: ${user?.email ?? 'unknown'})`)

      const userRoom = `user:${user.id}`
      await socket.join(userRoom)

      try {
        await UserSocket.create({
          userId: user.id,
          socketId: socket.id,
        })
      } catch (error) {
        logger.error(`[WsService] Failed to save socket_id for user ${user.id}: ${error.message}`)
      }

      socket.on('join', async (room: unknown, ack?: (err?: Error) => void) => {
        if (typeof room !== 'string') {
          ack?.(new Error('Invalid room'))
          return
        }
        const allowed = await isRoomJoinAllowed(user, room)
        if (!allowed) {
          logger.warn(`Socket ${socket.id} denied join to room "${room}"`)
          ack?.(new Error('Forbidden'))
          return
        }
        await socket.join(room)
        logger.debug(`Socket ${socket.id} joined room: ${room}`)

        // Check if we need to start Docker polling
        const deviceMatch = /^device\.(\d+)$/.exec(room)
        if (deviceMatch) {
          const deviceId = Number.parseInt(deviceMatch[1]!, 10)
          this.startDockerPolling(deviceId)
        }

        if (room === 'admin:logs') {
          this.startLogPolling()
        }

        ack?.()
      })

      socket.on('leave', async (room: unknown) => {
        if (typeof room !== 'string') return
        if (room === userRoom) {
          return
        }
        const allowed = await isRoomJoinAllowed(user, room)
        if (!allowed) return

        await socket.leave(room)
        logger.debug(`Socket ${socket.id} left room: ${room}`)

        // Check if we can stop Docker polling
        const deviceMatch = /^device\.(\d+)$/.exec(room)
        if (deviceMatch) {
          const deviceId = Number.parseInt(deviceMatch[1]!, 10)
          await this.stopDockerPolling(deviceId)
        }

        if (room === 'admin:logs') {
          await this.stopLogPolling()
        }
      })

      socket.on('disconnecting', async () => {
        // Rooms the socket is about to leave
        const currentRooms = Array.from(socket.rooms)
        for (const room of currentRooms) {
          const deviceMatch = /^device\.(\d+)$/.exec(room)
          if (deviceMatch) {
            const deviceId = Number.parseInt(deviceMatch[1]!, 10)
            // Use a short delay or process.nextTick to ensure the socket is counted as "gone" from the room
            process.nextTick(async () => {
              await this.stopDockerPolling(deviceId)
            })
          } else if (room === 'admin:logs') {
            process.nextTick(async () => {
              await this.stopLogPolling()
            })
          }
        }
      })

      socket.on('disconnect', async () => {
        logger.info(`Client disconnected: ${socket.id}`)
        try {
          await UserSocket.query().where('socket_id', socket.id).delete()
        } catch (error) {
          logger.error(`[WsService] Failed to remove socket_id ${socket.id}: ${error.message}`)
        }
      })
    })
  }

  private async startDockerPolling(deviceId: number) {
    if (this.dockerPollers.has(deviceId)) {
      return
    }

    const device = await Device.find(deviceId)
    if (!device || !device.has_docker) {
      return
    }

    logger.info(`Starting Docker polling for device ${deviceId}`)

    // Initial fetch
    this.refreshDockerMetrics(deviceId)

    const timer = setInterval(() => {
      this.refreshDockerMetrics(deviceId)
    }, 10000) // 10 seconds

    this.dockerPollers.set(deviceId, timer)
  }

  private async stopDockerPolling(deviceId: number) {
    const room = `device.${deviceId}`
    const sockets = await this.io?.in(room).fetchSockets()

    // If no sockets left in the room, stop polling
    if (!sockets || sockets.length === 0) {
      const timer = this.dockerPollers.get(deviceId)
      if (timer) {
        clearInterval(timer)
        this.dockerPollers.delete(deviceId)
        logger.info(`Stopped Docker polling for device ${deviceId}`)
      }
    }
  }

  private async refreshDockerMetrics(deviceId: number) {
    try {
      const dockerService = await app.container.make(DockerService)
      const device = await Device.find(deviceId)
      if (device && device.has_docker) {
        await dockerService.broadcastMetrics(device)
      }
    } catch (error) {
      logger.error(`Error refreshing Docker metrics for device ${deviceId}: ${error.message}`)
    }
  }

  private startLogPolling() {
    if (this.logPoller) return

    const logPath = app.tmpPath('app.log')
    try {
      if (fs.existsSync(logPath)) {
        this.lastLogSize = fs.statSync(logPath).size
      }
    } catch {}

    this.logPoller = setInterval(() => {
      try {
        if (!fs.existsSync(logPath)) return
        const stat = fs.statSync(logPath)

        if (stat.size > this.lastLogSize) {
          const stream = fs.createReadStream(logPath, { start: this.lastLogSize, end: stat.size })
          this.lastLogSize = stat.size

          let buffer = ''
          stream.on('data', (chunk) => {
            buffer += chunk.toString()
          })
          stream.on('end', () => {
            const lines = buffer.split('\n')
            for (const line of lines) {
              if (!line.trim()) continue
              try {
                const parsed = JSON.parse(line)
                const levelString = this.mapPinoLevel(parsed.level)
                const logEntry = {
                  id: Date.now() + Math.floor(Math.random() * 10000), // temp id
                  time: parsed.time,
                  level: levelString,
                  message: parsed.msg || '',
                  context: { ...parsed },
                }
                this.io?.to('admin:logs').emit('log.created', logEntry)
              } catch (e) {
                this.io?.to('admin:logs').emit('log.created', {
                  id: Date.now() + Math.floor(Math.random() * 10000),
                  time: Date.now(),
                  level: 'info',
                  message: line,
                  context: {},
                })
              }
            }
          })
        } else if (stat.size < this.lastLogSize) {
          // Log was cleared or rotated
          this.lastLogSize = stat.size
        }
      } catch (err: any) {
        logger.error(`Error polling logs: ${err.message}`)
      }
    }, 1500)
  }

  private async stopLogPolling() {
    const room = 'admin:logs'
    const sockets = await this.io?.in(room).fetchSockets()
    if (!sockets || sockets.length === 0) {
      if (this.logPoller) {
        clearInterval(this.logPoller)
        this.logPoller = undefined
        logger.info('Stopped system logs polling for WS')
      }
    }
  }
}

const ws = new WsService()
export default ws
