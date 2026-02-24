import { Server } from 'socket.io'
import server from '@adonisjs/core/services/server'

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

    this.io.on('connection', (socket) => {
      console.log(`Client connected: ${socket.id}`)

      socket.on('join', (room) => {
        console.log(`Client ${socket.id} joined room: ${room}`)
        socket.join(room)
      })

      socket.on('leave', (room) => {
        console.log(`Client ${socket.id} left room: ${room}`)
        socket.leave(room)
      })

      socket.on('disconnect', () => {
        console.log(`Client disconnected: ${socket.id}`)
      })
    })
  }
}

const ws = new WsService()
export default ws
