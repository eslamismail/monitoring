
import string from '@adonisjs/core/helpers/string'

console.log('snakeCase("cpu_cores"):', string.snakeCase('cpu_cores'))
console.log('snakeCase("cpuCores"):', string.snakeCase('cpuCores'))
console.log('snakeCase("ram_total_gb"):', string.snakeCase('ram_total_gb'))
console.log('snakeCase("ramTotalGb"):', string.snakeCase('ramTotalGb'))
