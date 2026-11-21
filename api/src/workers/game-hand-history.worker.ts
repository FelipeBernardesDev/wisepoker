import { Job } from 'bullmq'
import { HandHistoryJobData } from '@/queues/game-queues.js'
import { withLock } from '@/lib/redis.js'
import { prisma } from '@/lib/prisma.js'
import { HOUSE_EMAIL } from '@/config/system.js'
import { randomUUID } from 'node:crypto'
import { logger } from '@/lib/logger.js'

export async function processHandHistory(job: Job<HandHistoryJobData>): Promise<void> {
    const { tableId, handNumber, rakeAmount, currency, winners } = job.data

    logger.info(
        { tableId, handNumber, rakeAmount, currency, winnerCount: winners.length },
        'Processing hand history and rake settlement',
    )

    if (rakeAmount <= 0) {
        logger.debug({ tableId, handNumber }, 'No rake collected for this hand')
        return
    }

    // Atomic rake settlement with Redlock
    await withLock(`lock:table:settlement:${tableId}`, 10000, async () => {
        await prisma.$transaction(async (tx) => {
            // Find platform HOUSE account for the table's currency
            const houseAccount = await tx.account.findFirst({
                where: {
                    type: 'HOUSE',
                    currency,
                    user: { email: HOUSE_EMAIL },
                },
            })

            if (!houseAccount) {
                logger.warn({ currency, HOUSE_EMAIL }, 'Platform HOUSE account not found for rake settlement')
                return
            }

            const rakeBigInt = BigInt(Math.floor(rakeAmount))
            const txId = randomUUID()

            // Credit the collected rake to the HOUSE account
            await tx.account.update({
                where: { id: houseAccount.id },
                data: { balance: { increment: rakeBigInt } },
            })

            await tx.ledgerEntry.create({
                data: {
                    accountId: houseAccount.id,
                    transactionId: txId,
                    amount: rakeBigInt,
                    type: 'RAKE',
                    referenceId: tableId,
                },
            })

            logger.info(
                { tableId, handNumber, rakeBigInt: rakeBigInt.toString(), houseAccountId: houseAccount.id },
                'Rake settled successfully into HOUSE account',
            )
        })
    })
}
