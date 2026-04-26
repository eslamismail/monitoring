import db from '@adonisjs/lucid/services/db'

async function checkColumns() {
  try {
    const columns = await db.rawQuery('SHOW COLUMNS FROM devices')
    console.log(JSON.stringify(columns[0], null, 2))
    process.exit(0)
  } catch (err) {
    console.error(err)
    process.exit(1)
  }
}

checkColumns()
