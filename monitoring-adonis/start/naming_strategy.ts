import { BaseModel, SnakeCaseNamingStrategy } from '@adonisjs/lucid/orm'

export class CustomNamingStrategy extends SnakeCaseNamingStrategy {}

BaseModel.namingStrategy = new CustomNamingStrategy()
