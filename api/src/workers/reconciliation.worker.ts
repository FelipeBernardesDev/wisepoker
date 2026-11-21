import { Job } from 'bullmq'
import { ReconciliationJobData } from '@/queues/game-queues.js'
import { prisma } from '@/lib/prisma.js'
import { logger } from '@/lib/logger.js'

/**
 * Reconciliation & Maintenance Worker
 *
 * Periodic background tasks:
 * 1. Clean up expired authentication sessions
 * 2. Account balance vs ledger sum integrity check (audits double-entry ledger correctness)
 */
export async function processReconciliation(job?: Job<ReconciliationJobData>): Promise<{
    expiredSessionsDeleted: number
    checkedAccounts: number
    mismatches: number
}> {
    const windowHours = job?.data?.windowHours ?? 24
    const batchSize = job?.data?.batchSize ?? 100

    logger.info({ windowHours, batchSize }, 'Reconciliation worker run started')

    let expiredSessionsDeleted = 0
    let checkedAccounts = 0
    let mismatches = 0

    // 1. Clean up expired sessions
    try {
        const deletedSessions = await prisma.session.deleteMany({
            where: { expiresAt: { lt: new Date() } },
        })
        expiredSessionsDeleted = deletedSessions.count
        if (expiredSessionsDeleted > 0) {
            logger.info({ count: expiredSessionsDeleted }, 'Cleaned up expired user sessions')
        }
    } catch (err) {
        logger.error({ err }, 'Failed to clean up expired sessions')
    }

    // 2. Account balance vs ledger sum integrity check (sample-based)
    try {
        const recentAccounts = await prisma.account.findMany({
            where: {
                entries: {
                    some: {
                        createdAt: {
                            gte: new Date(Date.now() - windowHours * 60 * 60 * 1000),
                        },
                    },
                },
            },
            select: {
                id: true,
                publicId: true,
                userId: true,
                currency: true,
                type: true,
                balance: true,
            },
            take: batchSize,
            orderBy: { id: 'desc' },
        })

        checkedAccounts = recentAccounts.length

        for (const account of recentAccounts) {
            try {
                const sumResult = await prisma.ledgerEntry.aggregate({
                    where: { accountId: account.id },
                    _sum: { amount: true },
                })

                const ledgerSum = sumResult._sum.amount ?? 0n
                const cachedBalance = account.balance

                if (ledgerSum !== cachedBalance) {
                    mismatches++
                    logger.warn(
                        {
                            accountId: account.id,
                            accountPublicId: account.publicId,
                            userId: account.userId,
                            currency: account.currency,
                            type: account.type,
                            cachedBalance: cachedBalance.toString(),
                            ledgerSum: ledgerSum.toString(),
                            diff: (cachedBalance > ledgerSum
                                ? cachedBalance - ledgerSum
                                : ledgerSum - cachedBalance
                            ).toString(),
                        },
                        'Ledger reconciliation mismatch detected for account',
                    )
                }
            } catch (err) {
                logger.error({ accountId: account.id, err }, 'Failed checking account ledger sum')
            }
        }
    } catch (err) {
        logger.error({ err }, 'Failed to query accounts for reconciliation')
    }

    logger.info(
        { expiredSessionsDeleted, checkedAccounts, mismatches },
        'Reconciliation worker run completed',
    )

    return {
        expiredSessionsDeleted,
        checkedAccounts,
        mismatches,
    }
}
