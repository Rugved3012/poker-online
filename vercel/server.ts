import { waitUntil } from '@vercel/functions'
import { app } from './app'
import { RedisStore } from './redis'

/** Set by the Redis store that is connected to the project in Vercel. */
const url = process.env.REDIS_URL || process.env.KV_URL
if (!url) console.error('No REDIS_URL: connect a Redis store to this project under Storage, then deploy again.')

export default app({ store: url ? RedisStore.at(url) : null, linger: waitUntil })
