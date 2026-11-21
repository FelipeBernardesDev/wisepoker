import { Redis } from 'ioredis'
import Redlock from 'redlock'
import { env } from '@/config/env.js'
import { logger } from './logger.js'

export const redisConnectionOptions = {
    host: env.REDIS_HOST,
    port: env.REDIS_PORT,
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    lazyConnect: true,
}

let redisClient: Redis | null = null
let redlockClient: Redlock | null = null

export function getRedisClient(): Redis {
    if (!redisClient) {
        redisClient = new Redis(redisConnectionOptions)

        redisClient.on('error', (err: Error) => {
            logger.error({ err }, 'Redis connection error')
        })
    }
    return redisClient
}

export function getRedlock(client?: Redis): Redlock {
    if (!redlockClient) {
        const redis = client ?? getRedisClient()
        redlockClient = new Redlock([redis], {
            driftFactor: 0.01,
            retryCount: 10,
            retryDelay: 200,
            retryJitter: 100,
            automaticExtensionThreshold: 500,
        })

        redlockClient.on('error', (err: Error) => {
            if (err.name !== 'ResourceLockedError') {
                logger.error({ err }, 'Redlock error')
            }
        })
    }
    return redlockClient
}

export async function withLock<T>(
    resource: string,
    ttlMs: number,
    routine: () => Promise<T>,
): Promise<T> {
    const redlock = getRedlock()
    const lock = await redlock.acquire([resource], ttlMs)
    try {
        return await routine()
    } finally {
        await lock.release().catch((err: Error) => {
            logger.warn({ err, resource }, 'Failed to release Redlock')
        })
    }
}

export async function closeRedis(): Promise<void> {
    if (redlockClient) {
        await redlockClient.quit().catch(() => {})
        redlockClient = null
    }
    if (redisClient) {
        await redisClient.quit().catch(() => {})
        redisClient = null
    }
}

export const redis = getRedisClient()
export const redlock = getRedlock()

