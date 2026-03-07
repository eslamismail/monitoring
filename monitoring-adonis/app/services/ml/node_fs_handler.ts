import * as tf from '@tensorflow/tfjs'
import { writeFile, readFile, mkdir } from 'node:fs/promises'
import path from 'node:path'

/**
 * Custom Node.js IO Handler for TensorFlow.js
 * Saves/Loads model topology (JSON) and weights (Binary) to/from disk.
 */
export class NodeFileSystemHandler implements tf.io.IOHandler {
  constructor(private modelPath: string) {}

  async save(modelArtifacts: tf.io.ModelArtifacts): Promise<tf.io.SaveResult> {
    const weightsPath = path.join(this.modelPath, 'weights.bin')
    const modelJsonPath = path.join(this.modelPath, 'model.json')

    await mkdir(this.modelPath, { recursive: true })

    // 1. Prepare model artifacts for JSON serialization
    const artifactsCopy: any = { ...modelArtifacts }

    // Weight data must be saved separately as binary
    if (modelArtifacts.weightData) {
      const weightData = Buffer.from(modelArtifacts.weightData as ArrayBuffer)
      await writeFile(weightsPath, weightData)

      // Update the manifest to point to our local file
      artifactsCopy.weightData = undefined
      if (artifactsCopy.weightSpecs) {
        // Keep specs
      }
    }

    // 2. Save topology and metadata
    await writeFile(modelJsonPath, JSON.stringify(artifactsCopy))

    return {
      modelArtifactsInfo: {
        dateSaved: new Date(),
        modelTopologyType: 'JSON',
        weightDataBytes: modelArtifacts.weightData
          ? (modelArtifacts.weightData as any).byteLength
          : 0,
      },
    }
  }

  async load(): Promise<tf.io.ModelArtifacts> {
    const weightsPath = path.join(this.modelPath, 'weights.bin')
    const modelJsonPath = path.join(this.modelPath, 'model.json')

    // 1. Load topology
    const modelJson = JSON.parse(await readFile(modelJsonPath, 'utf8'))

    // 2. Load weights
    const weightData = await readFile(weightsPath)
    modelJson.weightData = weightData.buffer.slice(
      weightData.byteOffset,
      weightData.byteOffset + weightData.byteLength
    )

    return modelJson as tf.io.ModelArtifacts
  }
}

/**
 * Helper to create the IO handler.
 */
export function nodeFileSystem(path: string): tf.io.IOHandler {
  return new NodeFileSystemHandler(path)
}
