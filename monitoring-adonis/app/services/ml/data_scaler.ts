/**
 * Simple Z-score (Standard) Scaler for ML features.
 * Normalizes data to have a mean of 0 and a standard deviation of 1.
 */
export class DataScaler {
  private means: number[] = []
  private stds: number[] = []
  private featureCount: number = 0

  // Feature order: cpu(0), memory(1), disk(2), procs(3), maxCP(4), maxMP(5), netIn(6), netOut(7),
  // forecastCpu(8), forecastMem(9), forecastNetIn(10), forecastNetOut(11), cpuLag1(12), cpuLag2(13),
  // memLag1(14), memLag2(15), cpuDiff(16), hourSin(17), hourCos(18), dayOfWeekSin(19),
  // dayOfWeekCos(20), storage_total_gb(21), cpu_cores(22), ram_total_gb(23)
  private static readonly GLOBAL_PRIORS_MEANS = [
    30.0, 40.0, 50.0, 100.0, 10.0, 500.0, 1048576, 1048576, 30.0, 40.0, 1048576, 1048576, 30.0,
    30.0, 40.0, 40.0, 0.0, 0.0, 0.0, 0.0, 0.0, 100.0, 4.0, 8.0,
  ]

  private static readonly GLOBAL_PRIORS_STDS = [
    20.0, 25.0, 20.0, 50.0, 10.0, 500.0, 5242880, 5242880, 20.0, 25.0, 5242880, 5242880, 20.0, 20.0,
    25.0, 25.0, 10.0, 0.7, 0.7, 0.7, 0.7, 200.0, 2.0, 4.0,
  ]

  constructor(featureCount: number) {
    this.featureCount = featureCount
  }

  /**
   * Fit the scaler to the provided data using an outlier-resistant 2-pass Z-Score approach.
   * Blends with Global Priors to prevent bias on device with low/stable initial data.
   */
  fit(data: number[][] | Float32Array) {
    const isTypedArray = data instanceof Float32Array
    const rows = isTypedArray ? data.length / this.featureCount : data.length
    if (rows === 0) return

    const cols = this.featureCount
    this.means = new Array(cols).fill(0)
    this.stds = new Array(cols).fill(0)

    // Pass 1: Calculate initial means and stds
    const initialMeans = new Array(cols).fill(0)
    const initialStds = new Array(cols).fill(0)

    for (let j = 0; j < cols; j++) {
      let sum = 0
      for (let i = 0; i < rows; i++) {
        sum += isTypedArray ? (data as Float32Array)[i * cols + j] : (data as number[][])[i][j]
      }
      initialMeans[j] = sum / rows

      let sumSqDiff = 0
      for (let i = 0; i < rows; i++) {
        const val = isTypedArray ? (data as Float32Array)[i * cols + j] : (data as number[][])[i][j]
        sumSqDiff += Math.pow(val - initialMeans[j], 2)
      }
      initialStds[j] = Math.sqrt(sumSqDiff / rows) + 1e-8
    }

    // Pass 2: Calculate final means and stds based on clipped data (3-sigma clipping)
    // AND blend with Global Priors for stability
    const priorWeight = 150 // Equivalent to 150 samples of "representative" data
    const usePriors = cols === DataScaler.GLOBAL_PRIORS_MEANS.length

    for (let j = 0; j < cols; j++) {
      let sum = 0
      for (let i = 0; i < rows; i++) {
        let val = isTypedArray ? (data as Float32Array)[i * cols + j] : (data as number[][])[i][j]
        // Z-Score Clipping: Cap values at +/- 3 standard deviations
        const z = (val - initialMeans[j]) / initialStds[j]
        if (z > 3) val = initialMeans[j] + 3 * initialStds[j]
        else if (z < -3) val = initialMeans[j] - 3 * initialStds[j]

        sum += val
      }

      const rawMean = sum / rows
      if (usePriors) {
        const priorMean = DataScaler.GLOBAL_PRIORS_MEANS[j]
        this.means[j] = (rawMean * rows + priorMean * priorWeight) / (rows + priorWeight)
      } else {
        this.means[j] = rawMean
      }

      let sumSqDiff = 0
      for (let i = 0; i < rows; i++) {
        let val = isTypedArray ? (data as Float32Array)[i * cols + j] : (data as number[][])[i][j]
        const z = (val - initialMeans[j]) / initialStds[j]
        if (z > 3) val = initialMeans[j] + 3 * initialStds[j]
        else if (z < -3) val = initialMeans[j] - 3 * initialStds[j]

        sumSqDiff += Math.pow(val - this.means[j], 2)
      }

      const localVar = sumSqDiff / rows
      if (usePriors) {
        const priorStd = DataScaler.GLOBAL_PRIORS_STDS[j]
        const priorVar = Math.pow(priorStd, 2)
        const blendedVar = (localVar * rows + priorVar * priorWeight) / (rows + priorWeight)
        this.stds[j] = Math.sqrt(blendedVar) + 0.01
      } else {
        this.stds[j] = Math.sqrt(localVar) + 0.01
      }
    }
  }

  /**
   * Transform data using the fitted parameters.
   * Includes Z-score clipping at +/- 10 to prevent extreme outliers from
   * blowing up downstream MSE/reconstruction error calculations.
   */
  transform(data: number[][]): number[][] {
    return data.map((row) =>
      row.map((val, j) => {
        const z = (val - this.means[j]) / (this.stds[j] + 1e-8)
        return Math.max(-10, Math.min(10, z))
      })
    )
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
