/**
 * Simple Z-score (Standard) Scaler for ML features.
 * Normalizes data to have a mean of 0 and a standard deviation of 1.
 */
export class DataScaler {
  private means: number[] = []
  private stds: number[] = []
  private featureCount: number = 0

  constructor(featureCount: number) {
    this.featureCount = featureCount
  }

  /**
   * Fit the scaler to the provided data.
   */
  fit(data: number[][] | Float32Array) {
    const isTypedArray = data instanceof Float32Array
    const rows = isTypedArray ? data.length / this.featureCount : data.length
    if (rows === 0) return

    const cols = this.featureCount

    this.means = new Array(cols).fill(0)
    this.stds = new Array(cols).fill(0)

    // Calculate means
    for (let j = 0; j < cols; j++) {
      let sum = 0
      for (let i = 0; i < rows; i++) {
        sum += isTypedArray ? (data as Float32Array)[i * cols + j] : (data as number[][])[i][j]
      }
      this.means[j] = sum / rows
    }

    // Calculate standard deviations
    for (let j = 0; j < cols; j++) {
      let sumSqDiff = 0
      for (let i = 0; i < rows; i++) {
        const val = isTypedArray ? (data as Float32Array)[i * cols + j] : (data as number[][])[i][j]
        sumSqDiff += Math.pow(val - this.means[j], 2)
      }
      // Add a small epsilon to avoid division by zero
      this.stds[j] = Math.sqrt(sumSqDiff / rows) + 1e-8
    }
  }

  /**
   * Transform data using the fitted parameters.
   */
  transform(data: number[][]): number[][] {
    return data.map((row) => row.map((val, j) => (val - this.means[j]) / this.stds[j]))
  }

  /**
   * Reverse the transformation for a single feature or all features.
   */
  inverseTransform(data: number[][]): number[][] {
    return data.map((row) => row.map((val, j) => val * this.stds[j] + this.means[j]))
  }

  /**
   * Serialize the scaler parameters.
   */
  toJSON() {
    return {
      means: this.means,
      stds: this.stds,
      featureCount: this.featureCount,
    }
  }

  /**
   * Load parameters into the scaler.
   */
  static fromJSON(json: any): DataScaler {
    const data = typeof json === 'string' ? JSON.parse(json) : json
    const scaler = new DataScaler(data.featureCount || 0)
    scaler.means = data.means || []
    scaler.stds = data.stds || []
    return scaler
  }
}
