import { inject } from '@adonisjs/core'
import app from '@adonisjs/core/services/app'
import env from '#start/env'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdir, access, writeFile, readFile, unlink, readdir, rm } from 'node:fs/promises'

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
  public async exists(targetPath: string): Promise<boolean> {
    try {
      const fullPath = path.isAbsolute(targetPath)
        ? targetPath
        : path.join(this.getStoragePath(), targetPath)
      await access(fullPath)
      return true
    } catch {
      return false
    }
  }

  /**
   * Resolves a relative path to an absolute path within the storage directory.
   */
  public makePath(relativePath: string): string {
    return path.isAbsolute(relativePath)
      ? relativePath
      : path.join(this.getStoragePath(), relativePath)
  }

  /**
   * Writes a file to the storage directory.
   */
  public async writeFile(relativePath: string, data: string | Buffer): Promise<void> {
    const fullPath = this.makePath(relativePath)
    await this.ensureDir(path.dirname(fullPath))
    await writeFile(fullPath, data)
  }

  /**
   * Reads a file from the storage directory.
   */
  public async readFile(relativePath: string, encoding?: BufferEncoding): Promise<string | Buffer> {
    const fullPath = this.makePath(relativePath)
    if (encoding) {
      return await readFile(fullPath, encoding)
    }
    return await readFile(fullPath)
  }

  /**
   * Reads and parses a JSON file from storage.
   * Returns null if the file does not exist or is invalid.
   */
  public async readJson<T>(relativePath: string): Promise<T | null> {
    try {
      const content = (await this.readFile(relativePath, 'utf-8')) as string
      return JSON.parse(content) as T
    } catch {
      return null
    }
  }

  /**
   * Stringifies and writes data as JSON to storage.
   */
  public async writeJson(relativePath: string, data: any): Promise<void> {
    await this.writeFile(relativePath, JSON.stringify(data, null, 2))
  }

  /**
   * Deletes a file from the storage directory.
   */
  public async deleteFile(relativePath: string): Promise<void> {
    const fullPath = this.makePath(relativePath)
    if (await this.exists(fullPath)) {
      await unlink(fullPath)
    }
  }

  /**
   * Deletes a directory and its contents.
   */
  public async deleteDir(relativePath: string): Promise<void> {
    const fullPath = this.makePath(relativePath)
    if (await this.exists(fullPath)) {
      await rm(fullPath, { recursive: true, force: true })
    }
  }

  /**
   * Lists files in a directory.
   */
  public async listDir(relativePath: string): Promise<string[]> {
    const fullPath = this.makePath(relativePath)
    if (!(await this.exists(fullPath))) return []
    return await readdir(fullPath)
  }
}
