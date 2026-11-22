import pg from 'pg'
import { read } from 'read'
import argon2 from 'argon2'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import path from 'node:path'

const databaseName = 'monledger'
const databaseUrl =
  process.env.DATABASE_URL ?? `postgres://localhost:5432/${databaseName}`

const readInput = async (prompt: string, silent: boolean = false) => {
  return await read({ prompt, silent })
}

function quoteIdent(name: string) {
  return `"${name.replaceAll('"', '""')}"`
}

async function ensureDatabase(connectionString: string) {
  const url = new URL(connectionString)
  const name = decodeURIComponent(url.pathname.replace(/^\//, ''))
  const adminUrl = new URL(url)
  adminUrl.pathname = '/postgres'

  const admin = new pg.Client({ connectionString: adminUrl.toString() })
  await admin.connect()
  try {
    const existing = await admin.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [name],
    )
    if (existing.rowCount === 0) {
      await admin.query(`CREATE DATABASE ${quoteIdent(name)}`)
    }
  } finally {
    await admin.end()
  }
}

function saveDatabaseUrl(connectionString: string) {
  const envPath = path.join(import.meta.dirname, '../../../.env')
  const line = `DATABASE_URL=${connectionString}`
  if (!existsSync(envPath)) {
    writeFileSync(envPath, `${line}\n`)
    return
  }

  const current = readFileSync(envPath, 'utf8')
  if (/^DATABASE_URL=/m.test(current)) {
    return
  }
  writeFileSync(
    envPath,
    `${current.endsWith('\n') || current.length === 0 ? current : `${current}\n`}${line}\n`,
  )
}

async function main() {
  await ensureDatabase(databaseUrl)
  saveDatabaseUrl(databaseUrl)
  console.log(databaseUrl)

  const db = new pg.Client({ connectionString: databaseUrl })
  await db.connect()

  const schemaPath = path.join(import.meta.dirname, 'schema.sql')
  const schema = readFileSync(schemaPath, 'utf8')

  const premiumUsername = await readInput('Premium username: ')
  const premiumPassword = await readInput('Premium password: ', true)
  const basicUsername = await readInput('Basic username: ')
  const basicPassword = await readInput('Basic password: ', true)

  const addUser = async (
    username: string,
    password: string,
    role: 'premium' | 'basic',
  ) => {
    const passwordHash = await argon2.hash(password)
    await db.query(
      'INSERT INTO users(username, password_hash, role) VALUES ($1, $2, $3)',
      [username, passwordHash, role],
    )
  }

  try {
    await db.query('BEGIN')
    await db.query(schema)
    await addUser(premiumUsername, premiumPassword, 'premium')
    await addUser(basicUsername, basicPassword, 'basic')
    await db.query('COMMIT')
  } catch (error) {
    await db.query('ROLLBACK')
    throw error
  } finally {
    await db.end()
  }
}

main()
