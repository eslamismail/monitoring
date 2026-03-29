import { parentPort, workerData } from 'node:worker_threads'
import * as tf from '@tensorflow/tfjs'
import { writeFile } from 'node:fs/promises'
import { DataScaler } from './data_scaler.js'
import { nodeFileSystem } from './node_fs_handler.js'
import {
  processMetrics,
  createSequences,
  WINDOW_SIZE,
  FEATURE_COUNT,
  MlSpecs,
  MetricHistory,
} from './ml_helpers.js'

async function runTraining() {
  const {
    device_id,
    specs,
    raw_metrics,
    model_path,
    capacity_model_path,
    ae_model_path,
    existing_scaler,
  } = workerData as {
    device_id: number
    specs: MlSpecs
    raw_metrics: MetricHistory[]
    model_path: string
    capacity_model_path: string
    ae_model_path: string
    existing_scaler: any
  }

  // Use deviceId to avoid lint error and provide context
  console.log(`[Worker] Starting training for device ${device_id}`)

  try {
    // 1. Force CPU Backend for stability in worker threads (AdonisJS 4-core environment)
    await tf.setBackend('cpu')

    const groupedData = processMetrics(raw_metrics, specs)

    if (groupedData.length < WINDOW_SIZE + 5) {
      parentPort?.postMessage({ success: false, error: 'Insufficient data' })
      return
    }

    // 2. Prepare Data and Scaler ---
    const { sequences, targets } = createSequences(groupedData, WINDOW_SIZE, specs)

    // Apply log1p transform to targets for better LSTM learning on wide ranges
    const logTargets = targets.map((t) => [Math.log1p(t[0])])

    const flattenedSequences = new Float32Array(sequences.length * WINDOW_SIZE * FEATURE_COUNT)
    let offset = 0
    for (const seq of sequences) {
      for (const row of seq) {
        flattenedSequences.set(row, offset)
        offset += FEATURE_COUNT
      }
    }

    // Reuse existing scaler if available (persisted for 1 week by main service)
    let scaler: DataScaler
    if (existing_scaler) {
      scaler = DataScaler.fromJSON(existing_scaler)
      console.log(`[Worker] Reusing existing scaler for device ${device_id}`)
    } else {
      scaler = new DataScaler(FEATURE_COUNT)
      scaler.fit(flattenedSequences)
    }

    // MEMORY OPTIMIZATION: Reuse this scaled array for all models
    const scaledSequences = sequences.map((seq) => scaler.transform(seq))
    const xs = tf.tensor3d(scaledSequences)

    // 3. Train LSTM Crash Predictor with Attention ---
    const input = tf.input({ shape: [WINDOW_SIZE, FEATURE_COUNT] })
    let x = tf.layers
      .lstm({
        units: 32,
        returnSequences: true,
        recurrentInitializer: 'glorotUniform',
      })
      .apply(input) as tf.SymbolicTensor

    // Simple Self-Attention Block
    const attentionWeights = tf.layers
      .dense({ units: 1, activation: 'tanh' })
      .apply(x) as tf.SymbolicTensor
    const attentionFlatten = tf.layers.flatten().apply(attentionWeights) as tf.SymbolicTensor
    const attentionSoftmax = tf.layers
      .activation({ activation: 'softmax' })
      .apply(attentionFlatten) as tf.SymbolicTensor
    const attentionRepeat = tf.layers.repeatVector({ n: 32 }).apply(attentionSoftmax) as tf.SymbolicTensor
    const attentionPermute = tf.layers.permute({ dims: [2, 1] }).apply(attentionRepeat) as tf.SymbolicTensor

    const weightedSeq = tf.layers.multiply().apply([x, attentionPermute]) as tf.SymbolicTensor
    const context = tf.layers.globalAveragePooling1d().apply(weightedSeq) as tf.SymbolicTensor

    const d1 = tf.layers.dropout({ rate: 0.1 }).apply(context) as tf.SymbolicTensor
    const d2 = tf.layers.dense({ units: 16, activation: 'relu' }).apply(d1) as tf.SymbolicTensor
    const output = tf.layers.dense({ units: 1 }).apply(d2) as tf.SymbolicTensor

    const model = tf.model({ inputs: input, outputs: output })

    model.compile({
      optimizer: tf.train.adam(0.001),
      loss: (yTrue, yPred) => tf.losses.huberLoss(yTrue, yPred, 1.0),
    })

    const ys = tf.tensor2d(logTargets)

    try {
      await model.fit(xs, ys, {
        epochs: 100,
        batchSize: 128,
        verbose: 0,
        validationSplit: 0.1,
        callbacks: [
          tf.callbacks.earlyStopping({
            monitor: 'val_loss',
            patience: 10,
          }),
          new tf.CustomCallback({
            onEpochEnd: async (epoch: number) => {
              if ((epoch + 1) % 25 === 0) {
                await model.save(nodeFileSystem(model_path))
              }
            },
          }),
        ],
        yieldEvery: 'epoch',
      })
    } finally {
      // ys is only used for model training
      ys.dispose()
    }

    // Final save
    await model.save(nodeFileSystem(model_path))
    model.dispose()

    // Save scaler too
    await writeFile(`${model_path}/scaler.json`, JSON.stringify(scaler.toJSON()))

    // --- 4. Capacity Model (2nd Degree Polynomial) ---
    const capX = groupedData.map((d: any) => d.timestamp - groupedData[0].timestamp)
    const capY = groupedData.map((d: any) => d.capacity)

    const n = capX.length
    let sumX = 0,
      sumX2 = 0,
      sumX3 = 0,
      sumX4 = 0,
      sumY = 0,
      sumXY = 0,
      sumX2Y = 0
    for (let i = 0; i < n; i++) {
      const x = capX[i]
      const y = capY[i]
      const x2 = x * x
      sumX += x
      sumX2 += x2
      sumX3 += x2 * x
      sumX4 += x2 * x2
      sumY += y
      sumXY += x * y
      sumX2Y += x2 * y
    }

    const det =
      sumX4 * (sumX2 * n - sumX * sumX) -
      sumX3 * (sumX3 * n - sumX * sumX2) +
      sumX2 * (sumX3 * sumX - sumX2 * sumX2)

    let a = 0,
      b = 0,
      c = 0

    if (Math.abs(det) > 1e-12) {
      a =
        (sumX2Y * (sumX2 * n - sumX * sumX) -
          sumXY * (sumX3 * n - sumX * sumX2) +
          sumY * (sumX3 * sumX - sumX2 * sumX2)) /
        det
      b =
        (sumX4 * (sumXY * n - sumY * sumX) -
          sumX3 * (sumX2Y * n - sumY * sumX2) +
          sumX2 * (sumX2Y * sumX - sumXY * sumX2)) /
        det
      c =
        (sumX4 * (sumX2 * sumY - sumX * sumXY) -
          sumX3 * (sumX3 * sumY - sumX * sumX2Y) +
          sumX2 * (sumX3 * sumXY - sumX2 * sumX2Y)) /
        det
    } else {
      const denom = n * sumX2 - sumX * sumX
      if (Math.abs(denom) > 1e-12) {
        b = (n * sumXY - sumX * sumY) / denom
        c = (sumY - b * sumX) / n
      } else {
        b = 0
        c = n > 0 ? sumY / n : 0
      }
    }

    await writeFile(
      capacity_model_path,
      JSON.stringify({ a, b, c, firstTs: groupedData[0].timestamp })
    )

    // --- 5. Train LSTM Autoencoder (The Critic) ---
    const aeModel = tf.sequential()
    aeModel.add(
      tf.layers.lstm({
        units: 32,
        inputShape: [WINDOW_SIZE, FEATURE_COUNT],
        returnSequences: false,
        recurrentInitializer: 'glorotUniform',
      })
    )
    aeModel.add(tf.layers.repeatVector({ n: WINDOW_SIZE }))
    aeModel.add(
      tf.layers.lstm({
        units: 32,
        returnSequences: true,
        recurrentInitializer: 'glorotUniform',
      })
    )
    aeModel.add(tf.layers.dense({ units: FEATURE_COUNT }))

    aeModel.compile({
      optimizer: tf.train.adam(0.001),
      loss: (yTrue, yPred) => tf.losses.huberLoss(yTrue, yPred, 1.0),
    })

    // MEMORY OPTIMIZATION: Use the same xs tensor as for the crash model
    try {
      await aeModel.fit(xs, xs, {
        epochs: 50,
        batchSize: 128,
        verbose: 0,
        validationSplit: 0.1,
        yieldEvery: 'epoch',
        callbacks: [
          tf.callbacks.earlyStopping({
            monitor: 'val_loss',
            patience: 5,
          }),
          new tf.CustomCallback({
            onEpochEnd: async (epoch: number) => {
              if ((epoch + 1) % 25 === 0) {
                await aeModel.save(nodeFileSystem(ae_model_path))
              }
            },
          }),
        ],
      })
    } finally {
      xs.dispose()
    }

    // Path alignment: Use aeModelPath from main thread
    await aeModel.save(nodeFileSystem(ae_model_path))
    aeModel.dispose()

    parentPort?.postMessage({ success: true, scaler: scaler.toJSON() })
  } catch (err: any) {
    parentPort?.postMessage({ success: false, error: err.message })
  }
}

runTraining()
