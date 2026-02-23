import mysql from 'mysql2/promise'
import 'dotenv/config'

async function cleanup() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_DATABASE,
  })

  const tables = [
    'adonis_schema',
    'users',
    'devices',
    'device_groups',
    'metrics',
    'alerts',
    'incidents',
    'custom_oids',
    'access_tokens',
  ]

  console.log('Cleaning up tables in ' + process.env.DB_DATABASE + '...')

  // Disable foreign key checks
  await connection.execute('SET FOREIGN_KEY_CHECKS = 0')

  for (const table of tables) {
    try {
      await connection.execute(`DROP TABLE IF EXISTS ${table}`)
      console.log(`Dropped table ${table}`)
    } catch (e) {
      console.error(`Failed to drop table ${table}:`, e.message)
    }
  }

  // Re-enable foreign key checks
  await connection.execute('SET FOREIGN_KEY_CHECKS = 1')

  await connection.end()
  console.log('Cleanup complete.')
}

cleanup().catch(console.error)
