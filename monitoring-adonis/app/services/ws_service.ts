import { Server } from 'socket.io'
import server from '@adonisjs/core/services/server'
import User from '#models/user'
import Device from '#models/device'
import { Secret } from '@adonisjs/core/helpers'
import env from '#start/env'
import logger from '@adonisjs/core/services/logger'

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

      if (user) {
        user.socket_id = socket.id
        await user.save()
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
      })

      socket.on('disconnect', async () => {
        logger.info(`Client disconnected: ${socket.id}`)
        if (user) {
          user.socket_id = null
          await user.save()
        }
      })
    })
  }
}

const ws = new WsService()
export default ws
