import { Job } from 'bullmq'
import { SettleHandJobData } from '@/queues/game-queues.js'
import { withLock } from '@/lib/redis.js'
import { prisma } from '@/lib/prisma.js'
import { HOUSE_EMAIL } from '@/config/system.js'
import { randomUUID } from 'node:crypto'
import { logger } from '@/lib/logger.js'

function isUuid(str: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(str)
}

/**
 * Hand Settlement Worker
 *
 * Syncs game engine chip changes with the financial ledger after each hand.
 * Updates player IN_PLAY balances (HAND_WIN / HAND_LOSS) and credits the House account with rake.
 * Ensures zero-sum invariant: sum(playerNetChanges) + rakeTotal === 0.
 */
export async function processSettleHand(job: Job<SettleHandJobData>): Promise<void> {
    const { tableId, handId, playerNetChanges, rakeTotal, currency = 'PLAY' } = job.data

    const rakeAmount = BigInt(rakeTotal)
    const netTotal = Object.values(playerNetChanges).reduce<bigint>(
        (sum, change) => sum + BigInt(change),
        0n,
    )

    if (rakeAmount < 0n || netTotal + rakeAmount !== 0n) {
        throw new Error(
            `Unbalanced settlement for hand ${handId}: netTotal=${netTotal.toString()}, rakeAmount=${rakeAmount.toString()}`,
        )
    }

    const lockKey = `lock:table:${tableId}`

    await withLock(lockKey, 10000, async () => {
        await prisma.$transaction(async (tx) => {
            // Idempotency check: don't settle the same hand multiple times
            const existingSettlement = await tx.ledgerEntry.findFirst({
                where: {
                    referenceId: handId,
                    type: { in: ['HAND_WIN', 'HAND_LOSS', 'RAKE'] },
                },
            })

            if (existingSettlement) {
                logger.info({ handId, tableId }, 'Hand settlement already processed, skipping')
                return
            }

            const transactionId = randomUUID()

            // 1. Process rake credit to HOUSE account if rake > 0
            if (rakeAmount > 0n) {
                const houseAccount = await tx.account.findFirst({
                    where: {
                        type: 'HOUSE',
                        currency,
                        user: { email: HOUSE_EMAIL },
                    },
                })

                if (!houseAccount) {
                    throw new Error(`House account not found for currency ${currency}`)
                }

                await tx.ledgerEntry.create({
                    data: {
                        accountId: houseAccount.id,
                        transactionId,
                        amount: rakeAmount,
                        type: 'RAKE',
                        referenceId: handId,
                    },
                })

                await tx.account.update({
                    where: { id: houseAccount.id },
                    data: { balance: { increment: rakeAmount } },
                })
            }

            // 2. Process player net stack changes
            for (const [userId, netChangeValue] of Object.entries(playerNetChanges)) {
                const netChange = BigInt(netChangeValue)
                if (netChange === 0n) continue

                const user = await tx.user.findFirst({
                    where: isUuid(userId) ? { publicId: userId } : { id: Number(userId) },
                    select: { id: true },
                })

                if (!user) {
                    throw new Error(`User ${userId} not found for hand settlement`)
                }

                const account = await tx.account.findUnique({
                    where: {
                        userId_type_currency: {
                            userId: user.id,
                            type: 'IN_PLAY',
                            currency,
                        },
                    },
                })

                if (!account) {
                    throw new Error(`IN_PLAY account not found for user ${userId} (${currency})`)
                }

                const newBalance = account.balance + netChange
                if (newBalance < 0n) {
                    throw new Error(
                        `Settlement would make IN_PLAY negative for user ${userId}: current=${account.balance.toString()}, change=${netChange.toString()}`,
                    )
                }

                await tx.ledgerEntry.create({
                    data: {
                        accountId: account.id,
                        transactionId,
                        amount: netChange,
                        type: netChange > 0n ? 'HAND_WIN' : 'HAND_LOSS',
                        referenceId: handId,
                    },
                })

                if (netChange > 0n) {
                    await tx.account.update({
                        where: { id: account.id },
                        data: { balance: { increment: netChange } },
                    })
                } else {
                    await tx.account.update({
                        where: { id: account.id },
                        data: { balance: { decrement: -netChange } },
                    })
                }
            }
        })
    })

    logger.info({ handId, tableId, rakeTotal: rakeAmount.toString() }, 'Hand settled successfully')
}
