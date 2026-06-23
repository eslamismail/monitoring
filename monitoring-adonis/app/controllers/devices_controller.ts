import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { inject } from '@adonisjs/core'
import DevicesService from '../services/devices_service.js'
import User from '#models/user'
import {
  storeDeviceValidator,
  updateDeviceValidator,
  testConnectionValidator,
} from '#validators/device'
import { listQueryValidator } from '#validators/common'

import BaseController from '#controllers/base_controller'
import logger from '@adonisjs/core/services/logger'

@inject()
export default class DevicesController extends BaseController {
  constructor(private devicesService: DevicesService) {
    super()
  }

  /**
   * List devices with optional filtering and pagination.
   */
  async index(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User
    const data = await this.devicesService.index(
      user,
      await ctx.request.validateUsing(listQueryValidator)
    )
    return this.paginate(ctx, data)
  }

  /**
   * Create a new device.
   */
  async store(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as unknown as User

    // Check plan limitation
    const plan = await user.getActivePlan()
    if (plan && plan.max_devices !== 0) {
      const deviceCount = await db.from('devices').where('user_id', user.id).count('* as total')
      const total = Number(deviceCount[0].total)

      if (total >= plan.max_devices) {
        return this.error(
          ctx,
          `Device limit reached (${plan.max_devices}). Please upgrade your plan.`,
          403
        )
      }
    }

    const data = await ctx.request.validateUsing(storeDeviceValidator)
    const device = await this.devicesService.create(data, user)
    return this.success(ctx, device, 'Device created successfully', 201)
  }

  /**
   * Get batch AI predictions for all active devices.
   */
  async getAiPredictions(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User

    if (!(await this.checkFeature(ctx, 'AI'))) {
      return this.error(ctx, 'AI Insights are not included in your current plan.', 403)
    }

    const data = await this.devicesService.getAllAiPredictions(user)
    return this.success(ctx, data)
  }

  /**
   * Test SNMP connection to a device.
   */
  async testConnection(ctx: HttpContext) {
    const data = await ctx.request.validateUsing(testConnectionValidator)
    const result = await this.devicesService.testConnection(data)
    return this.success(ctx, result)
  }

  /**
   * Show device details with metrics and incidents.
   */
  async show(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User
    const data = await this.devicesService.getShowData(ctx.params.id, user)
    return this.success(ctx, data)
  }

  /**
   * Update device details.
   */
  async update(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User
    const data = await ctx.request.validateUsing(updateDeviceValidator)
    const device = await this.devicesService.update(ctx.params.id, data, user)
    return this.success(ctx, device, 'Device updated successfully')
  }

  /**
   * Delete a device.
   */
  async destroy(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User
    await this.devicesService.destroy(ctx.params.id, user)
    return this.success(ctx, null, 'Device deleted successfully')
  }

  /**
   * Run a speed test for a local agent device.
   */
  async runSpeedTest(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User
    const result = await this.devicesService.runSpeedTest(ctx.params.id, user)
    return this.success(ctx, result)
  }

  /**
   * Toggle device status (enable/disable).
   */
  async toggleStatus(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User
    const device = await this.devicesService.toggleStatus(ctx.params.id, user)
    const message = device.status === 'disabled' ? 'Device disabled' : 'Device enabled'
    return this.success(ctx, device, message)
  }

  /**
   * Trigger a manual poll for a device.
   */
  async poll(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User
    await this.devicesService.poll(ctx.params.id, user)
    return this.success(ctx, null, 'Poll triggered successfully')
  }

  /**
   * Train/Retrain ML model for a specific device.
   */
  async train(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User

    if (!(await this.checkFeature(ctx, 'AI'))) {
      return this.error(
        ctx,
        'AI Insights are not included in your current plan. Please upgrade.',
        403
      )
    }

    const result = await this.devicesService.trainModel(ctx.params.id, user)
    return this.success(ctx, result, 'Model training initiated')
  }

  /**
   * Get device metrics history (for charts).
   */
  async metrics(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User
    const query = await ctx.request.validateUsing(listQueryValidator)
    const data = await this.devicesService.getMetrics(ctx.params.id, user, query)
    return this.success(ctx, data)
  }

  /**
   * Get running processes on a device.
   */
  async processes(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User
    const data = await this.devicesService.getProcesses(ctx.params.id, user)
    return this.success(ctx, data)
  }

  /**
   * Get system logs for a device.
   */
  async logs(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User
    const page = ctx.request.input('page', 1)
    const limit = ctx.request.input('limit', 50)
    const search = ctx.request.input('search', '')
    logger.info(
      `[LOGS DEBUG] device=${ctx.params.id} page=${page} limit=${limit} search="${search}"`
    )
    const data = await this.devicesService.getLogs(ctx.params.id, user, page, limit, search)
    return this.success(ctx, data)
  }

  /**
   * Get paginated metrics history for a device (for data table).
   */
  async metricsHistory(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User
    const query = await ctx.request.validateUsing(listQueryValidator)
    const data = await this.devicesService.getMetricsHistory(ctx.params.id, query, user)
    return this.paginate(ctx, data)
  }

  /**
   * Get prediction history for a device.
   */
  async predictionHistory(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User

    if (!(await this.checkFeature(ctx, 'AI'))) {
      return this.error(ctx, 'AI Insights are not included in your current plan.', 403)
    }

    const limit = ctx.request.input('limit') ? Number(ctx.request.input('limit')) : 50
    const data = await this.devicesService.getPredictionHistory(ctx.params.id, user, limit)
    return this.success(ctx, data)
  }
  /**
   * Get tracked active users for a device.
   */
  async activeUsers(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User
    const query = ctx.request.qs()
    const data = await this.devicesService.getActiveUsers(ctx.params.id, user, query)
    return this.paginate(ctx, data)
  }

  /**
   * Manually trigger heavy log for a device.
   */
  async triggerHeavyLog(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User
    const result = await this.devicesService.triggerHeavyLog(ctx.params.id, user)
    return this.success(ctx, result, 'Heavy log triggered successfully')
  }
}
