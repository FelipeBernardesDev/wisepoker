import { Job } from 'bullmq'
import { HandHistoryJobData } from '@/queues/game-queues.js'
import { prisma } from '@/lib/prisma.js'
import { logger } from '@/lib/logger.js'

/**
 * Hand History Worker
 *
 * Persists completed hand data (board, pots, winners, actions) to the HandHistory table.
 * Financial ledger settlement (RAKE + HAND_WIN + HAND_LOSS) is handled atomically
 * by `settle-hand.worker.ts` to avoid duplicate credits.
 */
export async function processHandHistory(job: Job<HandHistoryJobData>): Promise<void> {
    const { tableId, handId, handNumber, rakeAmount, currency, winners, board, pots, players, actions } = job.data

    logger.info(
        { tableId, handId, handNumber, rakeAmount, currency, winnerCount: winners.length },
        'Persisting hand history',
    )

    try {
        const table = await prisma.table.findUnique({
            where: { publicId: tableId },
            select: { id: true },
        })

        if (!table) {
            logger.warn({ tableId, handId }, 'Table not found — skipping hand history persistence')
            return
        }

        // Idempotency: skip if hand already recorded
        const existing = await prisma.handHistory.findUnique({
            where: { handId },
            select: { id: true },
        })

        if (existing) {
            logger.debug({ handId }, 'Hand history already persisted — skipping')
            return
        }

        await prisma.handHistory.create({
            data: {
                tableId: table.id,
                handId,
                handNumber,
                currency,
                rakeAmount: Math.floor(rakeAmount),
                board: board ?? [],
                pots: pots ?? [],
                winners,
                players: players ?? [],
                actions: actions ?? [],
            },
        })

        logger.info({ tableId, handId, handNumber }, 'Hand history persisted to database')
    } catch (err) {
        logger.error({ err, tableId, handId }, 'Failed to persist hand history')
        throw err
    }
}
