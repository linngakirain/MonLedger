import pg from 'pg'
import { read } from 'read'
import { hash } from 'node-argon2'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const readInput = async (prompt: string, silent: boolean = false) => {
  return await read({ prompt, silent })
}

const connectionString = await readInput('Database URL: ')
const db = new pg.Client({ connectionString })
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
  const passwordHash = await hash(password)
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
