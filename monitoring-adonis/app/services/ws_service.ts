import { Server } from 'socket.io'
import server from '@adonisjs/core/services/server'
import User from '#models/user'
import Device from '#models/device'
import { Secret } from '@adonisjs/core/helpers'
import env from '#start/env'
import logger from '@adonisjs/core/services/logger'
import app from '@adonisjs/core/services/app'
import fs from 'node:fs'
import { join } from 'node:path'
import DockerService from '#services/docker_service'
// import DevicesService from '#services/devices_service'
import AuthService from '#services/auth_service'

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

async function isAdminUser(user: User): Promise<boolean> {
  return (
    (await user.hasRole('admin')) ||
    (await user.hasRole('super_admin')) ||
    (await user.hasRole('superadmin'))
  )
}

/** How often each socket's token and room memberships are re-validated. */
const REVALIDATE_INTERVAL_MS = 60_000

async function isRoomJoinAllowed(user: User, room: string): Promise<boolean> {
  if (!room || typeof room !== 'string') return false

  const userRoom = `room:user:${user.id}`
  if (room === userRoom) {
    return true
  }

  if (room === 'admin:logs' || room === 'room:admin') {
    const isAdmin = await isAdminUser(user)
    return isAdmin
  }

  // room:device:{id} = device's update channel; room:device:{id}:live = detail-view polling
  const deviceMatch = /^room:device:(\d+)(?::live)?$/.exec(room)
  if (deviceMatch) {
    const deviceId = Number.parseInt(deviceMatch[1]!, 10)
    const isAdmin = await isAdminUser(user)

    if (isAdmin) {
      return true
    }

    const owned = await Device.query().where('id', deviceId).where('user_id', user.id).first()
    return !!owned
  }

  const ticketMatch = /^room:ticket:(\d+)$/.exec(room)
  if (ticketMatch) {
    const ticketId = Number.parseInt(ticketMatch[1]!, 10)
    const isAdmin = await isAdminUser(user)

    if (isAdmin) {
      return true
    }

    const { default: Ticket } = await import('#models/ticket')
    const ticket = await Ticket.query().where('id', ticketId).where('user_id', user.id).first()
    return !!ticket
  }

  return false
}

class WsService {
  public io: Server | undefined

  /**
   * Targets a specific room or user for emission.
   * If a number or User model is provided, it targets the "user:{id}" room.
   */
  public async to(target: string | number | User) {
    if (!this.io) return

    if (typeof target === 'string') {
      return this.io.to(target)
    }

    const userId = typeof target === 'number' ? target : target.id
    return this.io.to(`room:user:${userId}`)
  }

  /**
   * Global broadcast to all connected clients.
   */
  public broadcast(event: string, payload: any) {
    return this.io?.emit(event, payload)
  }

  /**
   * Explicitly targets a user by ID or model.
   */
  public async toUser(user: number | string | User) {
    const id = typeof user === 'object' ? user.id : user
    return this.to(`room:user:${id}`)
  }
  private dockerPollers = new Map<number, NodeJS.Timeout>()
  private connectionsPollers = new Map<number, NodeJS.Timeout>()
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

  public async boot() {
    if (this.io || app.getEnvironment() !== 'web') {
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
        // Always re-authenticate recovered sessions: the token may have been
        // revoked or a different user may now be logged in on this client.
        skipMiddlewares: false,
      },
    } as any)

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

        // A recovered session (connectionStateRecovery) restores the previous
        // socket's rooms. Never let a different user inherit them.
        const previousUser = socket.data?.user as User | undefined
        if (socket.recovered && previousUser && previousUser.id !== user.id) {
          for (const room of socket.rooms) {
            if (room !== socket.id) socket.leave(room)
          }
          socket.data.subscriptions = new Set<string>()
        }

        socket.data.user = user
        socket.data.tokenId = parsedToken.identifier
        if (!(socket.data.subscriptions instanceof Set)) {
          socket.data.subscriptions = new Set<string>()
        }

        // Renew token on activity
        const authService = await app.container.make(AuthService)
        await authService.renewToken(parsedToken.identifier)

        next()
      } catch (error) {
        logger.error({ err: error }, 'Socket authentication error')
        next(new Error('Authentication failed: Server error'))
      }
    })

    this.io.on('connection', (socket) => {
      const user = socket.data.user as User
      logger.info(`Client connected: ${socket.id} (User: ${user?.email ?? 'unknown'})`)

      const userRoom = `room:user:${user.id}`
      const subscriptions = (socket.data.subscriptions =
        (socket.data.subscriptions as Set<string>) || new Set<string>())
      subscriptions.add(userRoom)

      // Join user room & check admin asynchronously without blocking listener registration
      socket.join(userRoom)
      isAdminUser(user)
        .then((isAdmin) => {
          if (isAdmin) {
            socket.join('room:admin')
            subscriptions.add('room:admin')
          }
        })
        .catch((err) => logger.error(`Error checking admin role: ${err.message}`))

      // Rooms restored by connection-state recovery were authorized for an
      // earlier session: re-check them now.
      if (socket.recovered) {
        this.revalidateSocket(socket).catch((err) =>
          logger.error(`Error revalidating recovered socket: ${err.message}`)
        )
      }

      // Periodically re-check the token (expiry / logout) and room access
      // (device reassigned, ticket moved, admin role removed).
      const revalidateTimer = setInterval(() => {
        this.revalidateSocket(socket).catch((err) =>
          logger.error(`Error revalidating socket ${socket.id}: ${err.message}`)
        )
      }, REVALIDATE_INTERVAL_MS)

      socket.on('join', async (room: unknown, ack?: (err?: Error) => void) => {
        if (typeof room !== 'string') {
          ack?.(new Error('Invalid room'))
          return
        }
        const allowed = await isRoomJoinAllowed(user, room)
        if (!allowed) {
          logger.warn(`Socket ${socket.id} denied join to room "${room}"`)
          if (socket.rooms.has(room)) await socket.leave(room)
          ;(socket.data.subscriptions as Set<string>).delete(room)
          ack?.(new Error('Forbidden'))
          return
        }
        await socket.join(room)
        const subscriptions = socket.data.subscriptions as Set<string>
        subscriptions.add(room)
        logger.debug(`Socket ${socket.id} subscribed to: ${room}`)

        // Docker/connections polling only for the detail-view ":live" channel
        const deviceMatch = /^room:device:(\d+):live$/.exec(room)
        if (deviceMatch) {
          const deviceId = Number.parseInt(deviceMatch[1]!, 10)
          this.startDockerPolling(deviceId).catch((err) =>
            logger.error(`Error starting Docker polling: ${err.message}`)
          )
          this.startConnectionsPolling(deviceId).catch((err) =>
            logger.error(`Error starting Connections polling: ${err.message}`)
          )
        }

        if (room === 'admin:logs') {
          this.startLogPolling()
        }

        ack?.()
      })

      socket.on('leave', async (room: unknown) => {
        if (typeof room !== 'string') return
        // Leaving is always allowed (except the private user room)
        if (room === userRoom || room === socket.id) {
          return
        }

        await socket.leave(room)
        const subscriptions = socket.data.subscriptions as Set<string>
        subscriptions.delete(room)
        logger.debug(`Socket ${socket.id} unsubscribed from: ${room}`)

        // Check if we can stop Docker polling
        const deviceMatch = /^room:device:(\d+):live$/.exec(room)
        if (deviceMatch) {
          const deviceId = Number.parseInt(deviceMatch[1]!, 10)
          await this.stopDockerPolling(deviceId)
          await this.stopConnectionsPolling(deviceId)
        }

        if (room === 'admin:logs') {
          await this.stopLogPolling()
        }
      })

      socket.on('ticket.typing', async (payload: any) => {
        if (!payload || !payload.ticketId) return
        const ticketId = Number(payload.ticketId)
        if (Number.isNaN(ticketId)) return
        const allowed = await isRoomJoinAllowed(user, `room:ticket:${ticketId}`)
        if (!allowed) return

        const target = await this.to(`room:ticket:${ticketId}`)
        target?.emit('ticket.typing.updated', {
          ticketId: ticketId,
          userId: user.id,
          userName: user.name || user.email,
          isTyping: !!payload.isTyping,
        })
      })

      socket.on('ticket.seen', async (payload: any) => {
        if (!payload || !payload.ticketId) return
        const ticketId = Number(payload.ticketId)
        if (Number.isNaN(ticketId)) return
        const allowed = await isRoomJoinAllowed(user, `room:ticket:${ticketId}`)
        if (!allowed) return

        try {
          const { default: TicketMessage } = await import('#models/ticket_message')
          const now = new Date()
          await TicketMessage.query()
            .where('ticket_id', ticketId)
            .whereNot('user_id', user.id)
            .whereNull('seen_at')
            .update({ seen_at: now })

          const target = await this.to(`room:ticket:${ticketId}`)
          target?.emit('ticket.seen', {
            ticketId: ticketId,
            userId: user.id,
            seenAt: now,
          })
        } catch (err: any) {
          logger.error(`Error handling socket ticket.seen: ${err.message}`)
        }
      })

      socket.on('disconnecting', async () => {
        clearInterval(revalidateTimer)
        // Subscriptions the socket is about to leave
        const currentSubs = socket.data.subscriptions as Set<string>
        if (currentSubs) {
          for (const room of currentSubs) {
            const deviceMatch = /^room:device:(\d+):live$/.exec(room)
            if (deviceMatch) {
              const deviceId = Number.parseInt(deviceMatch[1]!, 10)
              // Use a short delay or process.nextTick to ensure the socket is counted as "gone" from the room
              process.nextTick(() => {
                this.stopDockerPolling(deviceId, socket.id).catch((err) => logger.error(err))
                this.stopConnectionsPolling(deviceId, socket.id).catch((err) => logger.error(err))
              })
            } else if (room === 'admin:logs') {
              process.nextTick(() => {
                this.stopLogPolling(socket.id).catch((err) => logger.error(err))
              })
            }
          }
        }
      })

      socket.on('disconnect', async () => {
        logger.info(`Client disconnected: ${socket.id}`)
      })
    })
  }

  /**
   * Re-check that the socket's token is still valid and that it is still
   * allowed in every room it is in. Leaves rooms it lost access to and
   * disconnects the socket when its token is gone or expired.
   */
  private async revalidateSocket(socket: any) {
    const user = socket.data?.user as User | undefined
    const tokenId = socket.data?.tokenId
    if (!user || !tokenId) {
      socket.disconnect(true)
      return
    }

    const freshUser = await User.find(user.id)
    const token = freshUser ? await User.accessTokens.find(freshUser, tokenId) : null
    if (!freshUser || !token || token.isExpired()) {
      logger.info(`Socket ${socket.id} token no longer valid; disconnecting`)
      socket.emit('auth.expired')
      socket.disconnect(true)
      return
    }
    socket.data.user = freshUser

    const subs = socket.data.subscriptions as Set<string>
    const isAdmin = await isAdminUser(freshUser)
    for (const room of [...socket.rooms] as string[]) {
      if (room === socket.id) continue
      const allowed = room === 'room:admin' ? isAdmin : await isRoomJoinAllowed(freshUser, room)
      if (!allowed) {
        await socket.leave(room)
        subs?.delete(room)
        logger.warn(`Socket ${socket.id} removed from room "${room}" (access revoked)`)
      } else {
        subs?.add(room)
      }
    }
    if (isAdmin && !socket.rooms.has('room:admin')) {
      socket.join('room:admin')
      subs?.add('room:admin')
    }
  }

  /**
   * Disconnect every socket of a user (optionally only those opened with a
   * given access token), e.g. on logout or token revocation.
   */
  public async disconnectUser(userId: number, tokenId?: string | number) {
    if (!this.io) return
    const sockets = await this.io.in(`room:user:${userId}`).fetchSockets()
    for (const s of sockets) {
      if (tokenId !== undefined && String(s.data?.tokenId) !== String(tokenId)) continue
      s.disconnect(true)
    }
  }

  private async startDockerPolling(deviceId: number) {
    const device = await Device.find(deviceId)
    if (!device || !device.has_docker) {
      return
    }

    if (this.dockerPollers.has(deviceId)) {
      this.refreshDockerMetrics(deviceId)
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

  private async stopDockerPolling(deviceId: number, excludeSocketId?: string) {
    const room = `room:device:${deviceId}:live`
    // Check if ANY connected socket still has this device in their subscriptions
    const allSockets = await this.io?.fetchSockets()
    const stillInterested = allSockets?.some((s) => {
      if (excludeSocketId && s.id === excludeSocketId) return false
      const subs = s.data?.subscriptions as Set<string> | undefined
      return subs?.has(room)
    })

    // If no sockets left interested, stop polling
    if (!stillInterested) {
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

  private getLatestLogPath(): string | null {
    try {
      const storagePath = env.get('STORAGE_PATH', app.tmpPath())
      const dir = app.makePath(storagePath, 'logs', 'system')
      if (!fs.existsSync(dir)) return null

      const files = fs
        .readdirSync(dir)
        .filter((file) => file.startsWith('app') && file.endsWith('.log'))
        .map((file) => ({
          name: file,
          path: join(dir, file),
          mtime: fs.statSync(join(dir, file)).mtime.getTime(),
        }))
        .sort((a, b) => b.mtime - a.mtime)

      return files.length > 0 ? files[0]!.path : null
    } catch {
      return null
    }
  }

  private startLogPolling() {
    if (this.logPoller) return

    let currentLogPath = this.getLatestLogPath()
    try {
      if (currentLogPath && fs.existsSync(currentLogPath)) {
        this.lastLogSize = fs.statSync(currentLogPath).size
      } else {
        this.lastLogSize = 0
      }
    } catch {
      this.lastLogSize = 0
    }

    this.logPoller = setInterval(() => {
      try {
        const latestPath = this.getLatestLogPath()
        if (!latestPath) return

        // If log file changed (rotation)
        if (latestPath !== currentLogPath) {
          logger.info(`Log file rotated to ${latestPath}`)
          currentLogPath = latestPath
          this.lastLogSize = 0
        }

        if (!fs.existsSync(latestPath)) return
        const stat = fs.statSync(latestPath)

        if (stat.size > this.lastLogSize) {
          const stream = fs.createReadStream(latestPath, {
            start: this.lastLogSize,
            end: stat.size,
          })
          this.lastLogSize = stat.size

          let buffer = ''
          stream.on('data', (chunk) => {
            buffer += chunk.toString()
          })
          stream.on('end', async () => {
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
                const target = await this.to('admin:logs')
                target?.emit('log.created', logEntry)
              } catch (e) {
                const target = await this.to('admin:logs')
                target?.emit('log.created', {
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
          // Log was cleared or manually truncated
          this.lastLogSize = stat.size
        }
      } catch (err: any) {
        logger.error(`Error polling logs: ${err.message}`)
      }
    }, 1500)
  }

  private async stopLogPolling(excludeSocketId?: string) {
    const room = 'admin:logs'
    const allSockets = await this.io?.fetchSockets()
    const stillInterested = allSockets?.some((s) => {
      if (excludeSocketId && s.id === excludeSocketId) return false
      const subs = s.data?.subscriptions as Set<string> | undefined
      return subs?.has(room)
    })

    if (!stillInterested) {
      if (this.logPoller) {
        clearInterval(this.logPoller)
        this.logPoller = undefined
        logger.info('Stopped system logs polling for WS')
      }
    }
  }

  private async startConnectionsPolling(deviceId: number) {
    if (this.connectionsPollers.has(deviceId)) {
      this.refreshConnections(deviceId)
      return
    }

    logger.info(`Starting Connections polling for device ${deviceId}`)
    this.refreshConnections(deviceId)

    const timer = setInterval(() => {
      this.refreshConnections(deviceId)
    }, 10000)

    this.connectionsPollers.set(deviceId, timer)
  }

  private async stopConnectionsPolling(deviceId: number, excludeSocketId?: string) {
    const room = `room:device:${deviceId}:live`
    const allSockets = await this.io?.fetchSockets()
    const stillInterested = allSockets?.some((s) => {
      if (excludeSocketId && s.id === excludeSocketId) return false
      const subs = s.data?.subscriptions as Set<string> | undefined
      return subs?.has(room)
    })

    if (!stillInterested) {
      const timer = this.connectionsPollers.get(deviceId)
      if (timer) {
        clearInterval(timer)
        this.connectionsPollers.delete(deviceId)
        logger.info(`Stopped Connections polling for device ${deviceId}`)
      }
    }
  }

  private async refreshConnections(deviceId: number) {
    try {
      const DevicesService = (await import('#services/devices_service')).default
      const devicesService = await app.container.make(DevicesService)

      const device = await Device.find(deviceId)
      if (!device) return

      let owner: User | null = null
      if (device.user_id) {
        owner = await User.find(device.user_id)
      }
      if (!owner) {
        owner =
          (await User.query()
            .whereHas('userRoles', (q) => q.where('slug', 'admin'))
            .first()) || (await User.first())
      }
      if (!owner) return

      const connections = await devicesService.getActiveUsers(deviceId, owner)
      const target = await this.to(`room:device:${deviceId}:live`)
      target?.emit('connections.updated', { device_id: deviceId, ...(connections || {}) })
    } catch (error) {
      logger.error(`Error refreshing connections for device ${deviceId}: ${error.message}`)
    }
  }
}

const ws = new WsService()
export default ws
