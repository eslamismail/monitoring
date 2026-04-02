import { Server } from 'socket.io'
import server from '@adonisjs/core/services/server'
import User from '#models/user'
import Device from '#models/device'
import { Secret } from '@adonisjs/core/helpers'
import env from '#start/env'
import logger from '@adonisjs/core/services/logger'
import app from '@adonisjs/core/services/app'
import DockerService from '#services/docker_service'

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

  const deviceMatch = /^device\.(\d+)$/.exec(room)
  if (deviceMatch) {
    const deviceId = Number.parseInt(deviceMatch[1]!, 10)
    const owned = await Device.query()
      .where('id', deviceId)
      .where('user_id', user.id)
      .first()
    return !!owned
  }

  return false
}

class WsService {
  public io: Server | undefined
  private dockerPollers = new Map<number, NodeJS.Timeout>()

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
      pingTimeout: 60000,  // Wait 60 seconds for a pong to tolerate event loop delays during heavy tasks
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
          }
        }
      })

      socket.on('disconnect', async () => {
        logger.info(`Client disconnected: ${socket.id}`)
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
}

const ws = new WsService()
export default ws
