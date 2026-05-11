# MSSQL Stress Tester

This project connects to a Microsoft SQL Server, creates a database and a table, and inserts 1000 rows with a sleep interval between each.

## Setup

1. Update `.env` file with your SQL Server credentials.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the script:
   ```bash
   node index.js
   ```

## Configuration

- **Database Name**: `TestInsertDB`
- **Table Name**: `StressTest`
- **Sleep Interval**: 100ms (configurable in `index.js`)
- **Total Rows**: 1000
