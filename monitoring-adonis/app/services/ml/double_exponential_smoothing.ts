import { mlConfig } from '../../../config/ml.js'

export class DoubleExponentialSmoothing {
  private alpha: number
  private beta: number
  private level: number = 0
  private trend: number = 0
  private initialized: boolean = false

  constructor(alpha = mlConfig.smoothing.alpha, beta = mlConfig.smoothing.beta) {
    this.alpha = Math.max(0, Math.min(1, alpha))
    this.beta = Math.max(0, Math.min(1, beta))
  }

  fit(data: number[]) {
    if (data.length === 0) return
    this.level = data[0]
    this.trend = data.length > 1 ? data[1] - data[0] : 0
    this.initialized = true

    for (let i = 1; i < data.length; i++) {
      this.update(data[i])
    }
  }

  update(value: number) {
    if (!this.initialized) {
      this.level = value
      this.initialized = true
      return
    }
    const lastLevel = this.level
    this.level = this.alpha * value + (1 - this.alpha) * (this.level + this.trend)
    this.trend = this.beta * (this.level - lastLevel) + (1 - this.beta) * this.trend
  }

  predict(stepsAhead: number): number {
    if (!this.initialized) return 0
    return this.level + stepsAhead * this.trend
  }
}
