import { inject } from '@adonisjs/core'
import app from '@adonisjs/core/services/app'
import env from '#start/env'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdir, access } from 'node:fs/promises'

@inject()
export default class StorageService {
  /**
   * Resolves the absolute path to the persistent storage directory.
   * If running from a "build" directory, it moves up one level.
   */
  public getStoragePath(): string {
    const envPath = env.get('STORAGE_PATH')
    if (envPath) return path.resolve(envPath)

    const rootUrl = app.appRoot.toString()
    let rootPath = rootUrl
    
    // Convert file URL to path if necessary (Windows/ESM)
    if (rootUrl.startsWith('file:')) {
      rootPath = fileURLToPath(rootUrl)
    }

    // Normalize path to remove trailing slash for consistent check
    const normalizedRoot = rootPath.replace(/[\\/]$/, '')
    
    // If we are running inside 'build', storage should be in the parent project root
    if (normalizedRoot.endsWith('build')) {
      return path.join(path.dirname(normalizedRoot), 'storage')
    }

    // Default to 'storage' in the current root
    return path.join(normalizedRoot, 'storage')
  }

  /**
   * Resolves the path to the models directory.
   */
  public getModelsPath(): string {
    return path.join(this.getStoragePath(), 'models')
  }

  /**
   * Resolves the path to the incident logs directory.
   */
  public getIncidentLogsPath(): string {
    return path.join(this.getStoragePath(), 'logs', 'incidents')
  }

  /**
   * Ensures a directory exists.
   */
  public async ensureDir(dirPath: string): Promise<void> {
    if (!(await this.exists(dirPath))) {
      await mkdir(dirPath, { recursive: true })
    }
  }

  /**
   * Checks if a path exists.
   */
  private async exists(targetPath: string): Promise<boolean> {
    try {
      await access(targetPath)
      return true
    } catch {
      return false
    }
  }
}
