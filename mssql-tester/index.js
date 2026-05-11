require("dotenv").config();
const sql = require("mssql");

const config = {
  user: process.env.DB_USER || "sa",
  password: process.env.DB_PASSWORD || "YourStrong@Pass123",
  server: process.env.DB_HOST || "localhost",
  port: parseInt(process.env.DB_PORT) || 1433,
  options: {
    encrypt: false, // Use true for azure
    trustServerCertificate: true, // Change to true for local dev / self-signed certs
  },
};

async function run() {
  try {
    console.log("Connecting to SQL Server...");
    let pool = await sql.connect(config);

    const newDbName = "TestInsertDB";
    const tableName = "StressTest";

    console.log(`Creating database ${newDbName} if it doesn't exist...`);
    // We need to be in master to create a new DB
    await pool
      .request()
      .query(
        `IF NOT EXISTS (SELECT * FROM sys.databases WHERE name = '${newDbName}') CREATE DATABASE ${newDbName}`,
      );
    await pool.close();

    // Connect to the new database
    const newConfig = { ...config, database: newDbName };
    pool = await sql.connect(newConfig);

    console.log(`Creating table ${tableName}...`);
    await pool.request().query(`
            IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[${tableName}]') AND type in (N'U'))
            BEGIN
                CREATE TABLE ${tableName} (
                    id INT IDENTITY(1,1) PRIMARY KEY,
                    data_val NVARCHAR(255),
                    created_at DATETIME DEFAULT GETDATE()
                )
            END
        `);

    console.log("Starting insertion of 1000 rows with 100ms sleep...");
    for (let i = 1; i <= 10000000000; i++) {
      await pool
        .request()
        .input(
          "val",
          sql.NVarChar,
          `Test Data Row ${i} - ${new Date().toISOString()}`,
        )
        .query(`INSERT INTO ${tableName} (data_val) VALUES (@val)`);

      if (i % 100 === 0) {
        console.log(`Inserted ${i} rows...`);
      }

      // await sleep(100); // 100ms sleep between insertions
    }

    console.log("Completed 1000 insertions successfully!");
    await pool.close();
  } catch (err) {
    console.error("Error occurred:", err);
  }
}

run();
