import { Job } from 'bullmq'
import { HandHistoryJobData } from '@/queues/game-queues.js'
import { logger } from '@/lib/logger.js'

/**
 * Hand History Worker
 *
 * Audits and records completed hand summaries (winners, rake, hand number).
 * Financial ledger settlement (RAKE + HAND_WIN + HAND_LOSS) is handled atomically
 * by `settle-hand.worker.ts` to avoid duplicate credits.
 */
export async function processHandHistory(job: Job<HandHistoryJobData>): Promise<void> {
    const { tableId, handId, handNumber, rakeAmount, currency, winners } = job.data

    logger.info(
        {
            tableId,
            handId,
            handNumber,
            rakeAmount,
            currency,
            winnerCount: winners.length,
        },
        'Hand history recorded',
    )
}
