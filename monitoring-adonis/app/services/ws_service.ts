import { Server } from 'socket.io'
import server from '@adonisjs/core/services/server'
import User from '#models/user'
import { Secret } from '@adonisjs/core/helpers'

class WsService {
  public io: Server | undefined

  public boot() {
    /**
     * Ignore boot if io is already initialized
     */
    if (this.io) {
      return
    }

    this.io = new Server(server.getNodeServer(), {
      cors: {
        origin: '*',
      },
    })

    this.io.use(async (socket, next) => {
      try {
        // 1. Extract token from auth or headers
        let token = socket.handshake.auth.token
        if (!token) {
          const authHeader = socket.handshake.headers.authorization
          if (authHeader && authHeader.startsWith('Bearer ')) {
            token = authHeader.substring(7)
          }
        }

        if (!token) {
          return next(new Error('Authentication failed: Token missing'))
        }

        // 2. Verify token using Secret wrapper (required by AdonisJS 6)
        const parsedToken = await User.accessTokens.verify(new Secret(token))
        if (!parsedToken) {
          return next(new Error('Authentication failed: Invalid token'))
        }

        // 3. Fetch user and attach to socket data
        const user = await User.find(parsedToken.tokenableId)
        if (!user) {
          return next(new Error('Authentication failed: User not found'))
        }

        socket.data.user = user
        next()
      } catch (error) {
        console.error('Socket authentication error:', error)
        next(new Error('Authentication failed: Server error'))
      }
    })

    this.io.on('connection', async (socket) => {
      const user = socket.data.user as User
      console.log(`Client connected: ${socket.id} (User: ${user?.email || 'Unknown'})`)

      // Save socket_id to user database
      if (user) {
        user.socket_id = socket.id
        await user.save()
      }

      socket.on('join', (room) => {
        console.log(`Client ${socket.id} joined room: ${room}`)
        socket.join(room)
      })

      socket.on('leave', (room) => {
        console.log(`Client ${socket.id} left room: ${room}`)
        socket.leave(room)
      })

      socket.on('disconnect', async () => {
        console.log(`Client disconnected: ${socket.id}`)

        // Clear socket_id from user database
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
