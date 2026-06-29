import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import Ticket from '#models/ticket'
import TicketMessage from '#models/ticket_message'
import User from '#models/user'
import MailService from '#services/mail_service'
import ws from '#services/ws_service'
import { formatPaginatedResponse } from '#helpers/pagination_helper'

@inject()
export default class TicketsService {
  constructor(private mailService: MailService) {}

  /**
   * List tickets with pagination.
   * Admins see all tickets, regular users see only their own.
   */
  async index(
    user: User,
    query: {
      page?: number
      limit?: number
      status?: string
    }
  ) {
    const page = query.page || 1
    const limit = query.limit !== undefined ? Number(query.limit) : 15

    const qb = Ticket.query().preload('user')

    const isAdmin =
      (await user.hasRole('admin')) ||
      (await user.hasRole('super_admin')) ||
      (await user.hasRole('superadmin'))

    if (!isAdmin) {
      qb.where('user_id', user.id)
    }

    if (query.status) {
      qb.where('status', query.status)
    }

    // Order by most recent message date, falling back to ticket created_at
    const lastMessageOrder = db
      .from('ticket_messages')
      .select(db.raw('MAX(created_at)'))
      .whereRaw('ticket_messages.ticket_id = tickets.id')

    qb.orderByRaw(`COALESCE((${lastMessageOrder.toQuery()}), tickets.created_at) DESC`)

    // Also count the unseen messages for each ticket (messages not from the current user and not yet seen)
    qb.withCount('messages', (builder) => {
      builder.whereNull('seen_at').whereNot('user_id', user.id).as('unseen_messages_count')
    })

    // Limit=-1 means fetch all rows without pagination
    if (limit === -1) {
      const allRows = await qb
      const serialized = allRows.map((row) => {
        const json = row.toJSON()
        return {
          ...json,
          unseen_count: Number(row.$extras.unseen_messages_count || 0),
        }
      })
      return {
        data: serialized,
        meta: {
          total: allRows.length,
          per_page: allRows.length,
          current_page: 1,
          last_page: 1,
          first_page: 1,
          first_page_url: '',
          last_page_url: '',
          next_page_url: null,
          previous_page_url: null,
        },
      }
    }

    const result = await qb.paginate(page, limit)
    const paginated = formatPaginatedResponse(result)
    const rows = [...result]
    paginated.data = paginated.data.map((_: any, index: number) => {
      const original = rows[index]
      const serialized = original.serialize()
      return {
        ...serialized,
        unseen_count: original ? Number(original.$extras.unseen_messages_count || 0) : 0,
      }
    })
    return paginated
  }

  /**
   * Fetch a single ticket with its message history.
   * Restricts regular users to only their own tickets.
   */
  async show(id: number, user: User) {
    const ticket = await Ticket.query()
      .where('id', id)
      .preload('user')
      .preload('messages', (messagesQuery) => {
        messagesQuery.preload('user').orderBy('created_at', 'asc')
      })
      .firstOrFail()

    const isAdmin =
      (await user.hasRole('admin')) ||
      (await user.hasRole('super_admin')) ||
      (await user.hasRole('superadmin'))

    if (!isAdmin && ticket.userId !== user.id) {
      throw new Error('Unauthorized access to ticket')
    }

    return ticket
  }

  /**
   * Create a new ticket along with its first message in a transaction.
   * Sends email notification on success.
   */
  async create(user: User, data: { subject: string; message: string }) {
    const isAdmin =
      (await user.hasRole('admin')) ||
      (await user.hasRole('super_admin')) ||
      (await user.hasRole('superadmin'))

    if (isAdmin) {
      throw new Error('Administrators cannot open support tickets')
    }

    const ticket = await db.transaction(async (trx) => {
      // 1. Create ticket
      const newTicket = new Ticket()
      newTicket.subject = data.subject
      newTicket.userId = user.id
      newTicket.status = 'open'
      newTicket.useTransaction(trx)
      await newTicket.save()

      // 2. Create the initial message
      const ticketMsg = new TicketMessage()
      ticketMsg.ticketId = newTicket.id
      ticketMsg.userId = user.id
      ticketMsg.message = data.message
      ticketMsg.useTransaction(trx)
      await ticketMsg.save()

      return newTicket
    })

    // Load messages relation so MailService can access it
    await ticket.load('messages')

    // Broadcast new ticket to admins so their dashboard updates
    const admins = await User.query().whereHas('userRoles', (q) =>
      q.whereIn('slug', ['admin', 'super_admin', 'superadmin'])
    )
    for (const admin of admins) {
      ws.toUser(admin.id).then((t) => t?.emit('ticket.created', ticket.serialize()))
    }

    // Trigger email notification
    this.mailService.sendTicketEmail(ticket, user, true).catch((err) => {
      console.error('Failed to send ticket email:', err)
    })

    return ticket
  }

  /**
   * Create a reply to an existing ticket, broadcasts via socket.io, and emails.
   */
  async createReply(ticketId: number, user: User, data: { message: string }) {
    const ticket = await Ticket.findOrFail(ticketId)

    const isAdmin =
      (await user.hasRole('admin')) ||
      (await user.hasRole('super_admin')) ||
      (await user.hasRole('superadmin'))

    if (!isAdmin && ticket.userId !== user.id) {
      throw new Error('Unauthorized to reply to this ticket')
    }

    // Create the message
    const msg = await TicketMessage.create({
      ticketId,
      userId: user.id,
      message: data.message,
    })

    // Update ticket's updatedAt to reflect new message activity
    ticket.updatedAt = DateTime.now()
    await ticket.save()

    // Preload user author details for socket payload
    await msg.load('user')

    const serialized = msg.serialize()

    // 1. Broadcast message to ticket room (for users actively viewing this ticket)
    const target = await ws.to(`room:ticket:${ticketId}`)
    target?.emit('ticket.message.created', serialized)

    // 2. Also broadcast to recipient's personal room so they get notified
    //    even if they haven't opened this specific ticket
    if (isAdmin) {
      // Admin replying → notify the ticket owner via their personal room
      const ownerTarget = await ws.toUser(ticket.userId)
      ownerTarget?.emit('ticket.message.created', serialized)
    } else {
      // Ticket owner replying → notify all admins via their personal rooms
      const admins = await User.query().whereHas('userRoles', (q) =>
        q.whereIn('slug', ['admin', 'super_admin', 'superadmin'])
      )
      for (const admin of admins) {
        const adminTarget = await ws.toUser(admin.id)
        adminTarget?.emit('ticket.message.created', serialized)
      }
    }

    return msg
  }

  /**
   * Update the status of a ticket, broadcasts, and sends status update email.
   */
  async updateStatus(id: number, user: User, status: string) {
    const ticket = await Ticket.findOrFail(id)

    const isAdmin =
      (await user.hasRole('admin')) ||
      (await user.hasRole('super_admin')) ||
      (await user.hasRole('superadmin'))

    // Allow admins only to change the ticket status
    if (!isAdmin) {
      throw new Error('Unauthorized to change this ticket status. Admins only.')
    }

    ticket.status = status
    await ticket.save()

    // Broadcast status change to the room
    const roomTarget = await ws.to(`room:ticket:${id}`)
    roomTarget?.emit('ticket.status.updated', { ticketId: id, status })

    // Broadcast general update to owner user and admins
    ws.toUser(ticket.userId).then((t) => t?.emit('ticket.updated', ticket.serialize()))
    const admins = await User.query().whereHas('userRoles', (q) =>
      q.whereIn('slug', ['admin', 'super_admin', 'superadmin'])
    )
    for (const admin of admins) {
      ws.toUser(admin.id).then((t) => t?.emit('ticket.updated', ticket.serialize()))
    }

    // Send email notification only when closed
    if (status === 'closed') {
      this.mailService.sendTicketStatusEmail(ticket, status).catch((err) => {
        console.error('Failed to send ticket status email:', err)
      })
    }

    return ticket
  }

  /**
   * Mark all unread messages from the other party as seen.
   */
  async markSeen(ticketId: number, user: User) {
    const ticket = await Ticket.findOrFail(ticketId)
    const isAdmin =
      (await user.hasRole('admin')) ||
      (await user.hasRole('super_admin')) ||
      (await user.hasRole('superadmin'))

    if (!isAdmin && ticket.userId !== user.id) {
      throw new Error('Unauthorized to mark this ticket as seen')
    }

    const now = new Date()
    await TicketMessage.query()
      .where('ticket_id', ticketId)
      .whereNot('user_id', user.id)
      .whereNull('seen_at')
      .update({ seen_at: now })

    // Broadcast seen update to the room
    const target = await ws.to(`room:ticket:${ticketId}`)
    target?.emit('ticket.seen', { ticketId, userId: user.id, seenAt: now })
  }

  /**
   * Delete a ticket (admin only). Messages are cascade-deleted by the DB.
   */
  async delete(id: number, user: User) {
    const isAdmin =
      (await user.hasRole('admin')) ||
      (await user.hasRole('super_admin')) ||
      (await user.hasRole('superadmin'))

    if (!isAdmin) {
      throw new Error('Only administrators can delete tickets')
    }

    const ticket = await Ticket.findOrFail(id)
    const ticketOwnerId = ticket.userId

    await ticket.delete()

    // Broadcast deletion to the ticket room and the owner's personal room
    const roomTarget = await ws.to(`room:ticket:${id}`)
    roomTarget?.emit('ticket.deleted', { ticketId: id })

    const ownerTarget = await ws.toUser(ticketOwnerId)
    ownerTarget?.emit('ticket.deleted', { ticketId: id })
  }
}
