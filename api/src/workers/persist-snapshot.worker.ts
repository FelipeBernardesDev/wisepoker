import { Job } from 'bullmq'
import { PersistSnapshotJobData } from '@/queues/game-queues.js'
import { prisma } from '@/lib/prisma.js'
import { getRedisClient } from '@/lib/redis.js'
import { logger } from '@/lib/logger.js'

/**
 * Persist Snapshot Worker
 *
 * Syncs in-memory / Redis game state to PostgreSQL for crash recovery.
 * This is the "write-behind" persistence pattern.
 */
export async function processPersistSnapshot(job: Job<PersistSnapshotJobData>): Promise<void> {
    const { tableId, snapshot } = job.data

    logger.debug({ tableId }, 'Processing persist-snapshot job')

    // 1. Cache snapshot in Redis for fast recovery
    try {
        const redis = getRedisClient()
        await redis.set(`table:snapshot:${tableId}`, JSON.stringify(snapshot), 'EX', 86400)
    } catch (redisErr) {
        logger.warn({ tableId, err: redisErr }, 'Failed to cache table snapshot in Redis')
    }

    // 2. Persist snapshot to PostgreSQL
    try {
        await prisma.table.update({
            where: { publicId: tableId },
            data: {
                state: snapshot,
                status: 'ACTIVE',
            },
        })

        logger.debug({ tableId }, 'Persisted table snapshot to database')
    } catch (err) {
        logger.error({ tableId, err }, 'Failed to persist table snapshot to database')
        throw err
    }
}
