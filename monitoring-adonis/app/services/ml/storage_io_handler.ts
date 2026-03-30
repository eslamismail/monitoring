import * as tf from '@tensorflow/tfjs'
import path from 'node:path'
import StorageService from '../storage_service.js'

/**
 * Custom IO Handler for TensorFlow.js that uses the application's StorageService.
 * Saves/Loads model topology (JSON) and weights (Binary) via a centralized storage layer.
 */
export class StorageIOHandler implements tf.io.IOHandler {
  constructor(
    private storage: StorageService,
    private relativeModelPath: string
  ) {}

  async save(modelArtifacts: tf.io.ModelArtifacts): Promise<tf.io.SaveResult> {
    const weightsPath = path.join(this.relativeModelPath, 'weights.bin')
    const modelJsonPath = path.join(this.relativeModelPath, 'model.json')

    // 1. Prepare model artifacts for JSON serialization
    const artifactsCopy: any = { ...modelArtifacts }

    // Weight data must be saved separately as binary
    if (modelArtifacts.weightData) {
      const weightData = Buffer.from(modelArtifacts.weightData as ArrayBuffer)
      await this.storage.writeFile(weightsPath, weightData)

      // Remove binary data from JSON before saving
      artifactsCopy.weightData = undefined
    }

    // 2. Save topology and metadata
    await this.storage.writeFile(modelJsonPath, JSON.stringify(artifactsCopy))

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
    const weightsPath = path.join(this.relativeModelPath, 'weights.bin')
    const modelJsonPath = path.join(this.relativeModelPath, 'model.json')

    // 1. Load topology
    const modelJsonContent = (await this.storage.readFile(modelJsonPath, 'utf8')) as string
    const modelJson = JSON.parse(modelJsonContent)

    // 2. Load weights
    const weightData = (await this.storage.readFile(weightsPath)) as Buffer
    
    // Convert Buffer to ArrayBuffer for TensorFlow
    modelJson.weightData = weightData.buffer.slice(
      weightData.byteOffset,
      weightData.byteOffset + weightData.byteLength
    )

    return modelJson as tf.io.ModelArtifacts
  }
}

/**
 * Helper to create the Storage IO handler.
 */
export function storageFileSystem(storage: StorageService, relativePath: string): tf.io.IOHandler {
  return new StorageIOHandler(storage, relativePath)
}
