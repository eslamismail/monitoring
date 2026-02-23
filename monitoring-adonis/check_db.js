import mysql from 'mysql2/promise'
import 'dotenv/config'

async function check() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_DATABASE,
  })

  const [rows] = await connection.execute('SELECT name, batch FROM adonis_schema')
  console.log('Adonis Migrations:', rows)
  await connection.end()
}

check().catch(console.error)
