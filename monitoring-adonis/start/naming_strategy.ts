import { BaseModel, SnakeCaseNamingStrategy } from '@adonisjs/lucid/orm'
import string from '@adonisjs/core/helpers/string'

export class CustomNamingStrategy extends SnakeCaseNamingStrategy {
  serializedName(_model: typeof BaseModel, propertyName: string): string {
    return string.snakeCase(propertyName)
  }
}

BaseModel.namingStrategy = new CustomNamingStrategy()
