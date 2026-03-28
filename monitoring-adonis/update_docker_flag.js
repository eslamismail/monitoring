import mysql from 'mysql2/promise';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function run() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) {
    console.error('.env file not found');
    process.exit(1);
  }

  const envConfig = dotenv.parse(fs.readFileSync(envPath));
  
  const connection = await mysql.createConnection({
    host: envConfig.DB_HOST || '127.0.0.1',
    port: Number(envConfig.DB_PORT) || 3306,
    user: envConfig.DB_USER,
    password: envConfig.DB_PASSWORD,
    database: envConfig.DB_DATABASE,
  });

  console.log('Connected to database.');

  const [result] = await connection.execute(
    'UPDATE devices SET has_docker = 1 WHERE connection_type IN ("local_agent", "winrm")'
  );

  console.log(`Updated ${result.affectedRows} devices to enable Docker monitoring.`);
  await connection.end();
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
