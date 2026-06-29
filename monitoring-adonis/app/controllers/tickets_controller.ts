import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import TicketsService from '#services/tickets_service'
import { createTicketValidator, createMessageValidator, updateTicketStatusValidator } from '#validators/ticket'
import { listQueryValidator } from '#validators/common'
import BaseController from '#controllers/base_controller'

@inject()
export default class TicketsController extends BaseController {
  constructor(private ticketsService: TicketsService) {
    super()
  }

  /**
   * List support tickets
   */
  async index(ctx: HttpContext) {
    const validated = await ctx.request.validateUsing(listQueryValidator)
    const data = await this.ticketsService.index(ctx.auth.user!, validated)
    return this.paginate(ctx, data)
  }

  /**
   * Show support ticket details and chat thread
   */
  async show(ctx: HttpContext) {
    try {
      const user = ctx.auth.user!
      // Automatically mark messages as seen first so they are returned with correct seen_at timestamps
      await this.ticketsService.markSeen(ctx.params.id, user)
      const ticket = await this.ticketsService.show(ctx.params.id, user)
      return this.success(ctx, ticket)
    } catch (err: any) {
      return this.error(ctx, err.message, 403)
    }
  }

  /**
   * Create a new support ticket and send initial message
   */
  async store(ctx: HttpContext) {
    const validated = await ctx.request.validateUsing(createTicketValidator)
    const ticket = await this.ticketsService.create(ctx.auth.user!, validated)
    return this.success(ctx, ticket, 'Support ticket created successfully', 201)
  }

  /**
   * Send a chat reply/message to a ticket
   */
  async storeReply(ctx: HttpContext) {
    try {
      const validated = await ctx.request.validateUsing(createMessageValidator)
      const msg = await this.ticketsService.createReply(ctx.params.id, ctx.auth.user!, validated)
      return this.success(ctx, msg, 'Reply sent successfully', 201)
    } catch (err: any) {
      return this.error(ctx, err.message, 403)
    }
  }

  /**
   * Update status of a ticket
   */
  async updateStatus(ctx: HttpContext) {
    try {
      const validated = await ctx.request.validateUsing(updateTicketStatusValidator)
      const ticket = await this.ticketsService.updateStatus(ctx.params.id, ctx.auth.user!, validated.status)
      return this.success(ctx, ticket, 'Ticket status updated successfully')
    } catch (err: any) {
      return this.error(ctx, err.message, 403)
    }
  }

  /**
   * Delete a ticket (admin only)
   */
  async destroy(ctx: HttpContext) {
    try {
      await this.ticketsService.delete(ctx.params.id, ctx.auth.user!)
      return this.success(ctx, null, 'Ticket deleted successfully')
    } catch (err: any) {
      return this.error(ctx, err.message, 403)
    }
  }
}
