import { Job } from 'bullmq'
import {
    ActionTimeoutJobData,
    scheduleActionTimeout,
    scheduleHandHistory,
    scheduleHandTransition,
    schedulePersistSnapshot,
    scheduleSettleHand,
} from '@/queues/game-queues.js'
import { withLock } from '@/lib/redis.js'
import { prisma } from '@/lib/prisma.js'
import { tableManager } from '@/game/table-manager.js'
import { TableConfig } from '@/http/schemas/table/index.js'
import { ActionType } from '@pokertools/engine'
import { logger } from '@/lib/logger.js'

export async function processActionTimeout(job: Job<ActionTimeoutJobData>): Promise<void> {
    const { tableId, seat, playerId } = job.data

    logger.info({ tableId, seat, playerId }, 'Processing action timeout job')

    await withLock(`lock:table:${tableId}`, 5000, async () => {
        const table = await prisma.table.findUnique({
            where: { publicId: tableId },
            select: {
                publicId: true,
                config: true,
                status: true,
                currency: true,
            },
        })

        if (!table || table.status === 'CLOSED') {
            return
        }

        const config = table.config as unknown as TableConfig
        const engine = tableManager.getOrCreateEngine(tableId, config)
        const view = engine.view()

        // Check if it's still this seat/player's turn to act
        if (view.actionTo !== seat) {
            logger.debug(
                { tableId, seat, actionTo: view.actionTo },
                'Action already moved, skipping timeout',
            )
            return
        }

        const seatedPlayer = view.players[seat]
        if (!seatedPlayer || seatedPlayer.id !== playerId) {
            return
        }

        // Capture pre-action stacks for net change calculation
        const preActionStacks: Record<string, number> = {}
        for (const p of view.players) {
            if (p) {
                preActionStacks[p.id] = p.stack
            }
        }

        // Execute TIMEOUT action natively on the engine
        try {
            engine.act({
                type: ActionType.TIMEOUT,
                playerId,
            })
            logger.info({ tableId, seat, playerId }, 'Executed TIMEOUT on table engine')
        } catch (err: any) {
            logger.error({ err, tableId, seat, playerId }, 'Failed to execute TIMEOUT on engine')
            return
        }

        // Broadcast table updates via WebSocket
        tableManager.broadcastTableUpdate(tableId, config)
        tableManager.broadcastEvent(tableId, {
            type: 'ACTION_EXECUTED',
            tableId,
            action: {
                type: ActionType.TIMEOUT,
                seat,
                playerId,
            },
        })

        const updatedView = engine.view()

        // If another player must act next
        if (
            updatedView.actionTo !== null &&
            updatedView.actionTo !== undefined &&
            !(updatedView.winners && updatedView.winners.length > 0)
        ) {
            const nextPlayer = updatedView.players[updatedView.actionTo]
            if (nextPlayer) {
                const timeoutMs = (config.actionTimeoutSeconds ?? 15) * 1000
                await scheduleActionTimeout(
                    {
                        tableId,
                        seat: updatedView.actionTo,
                        playerId: nextPlayer.id,
                    },
                    timeoutMs,
                )
            }
        }

        // If hand has completed (winners determined)
        if (updatedView.winners && updatedView.winners.length > 0) {
            const handId = updatedView.handId ?? String(updatedView.handNumber)
            const rakeThisHand = updatedView.rakeThisHand ?? 0

            tableManager.broadcastEvent(tableId, {
                type: 'HAND_FINISHED',
                tableId,
                handNumber: updatedView.handNumber,
                winners: updatedView.winners,
                board: updatedView.board,
                pots: updatedView.pots,
                rake: rakeThisHand,
            })

            // Calculate player net changes
            const playerNetChanges: Record<string, string> = {}
            for (const p of updatedView.players) {
                if (!p) continue
                const preStack = preActionStacks[p.id]
                if (preStack === undefined) continue
                const netChange = p.stack - preStack
                if (netChange !== 0) {
                    playerNetChanges[p.id] = String(netChange)
                }
            }

            // Dispatch all post-hand workers
            await Promise.allSettled([
                scheduleSettleHand({
                    tableId,
                    handId,
                    currency: table.currency,
                    playerNetChanges,
                    rakeTotal: String(rakeThisHand),
                }),
                scheduleHandHistory({
                    tableId,
                    handId,
                    handNumber: updatedView.handNumber,
                    rakeAmount: rakeThisHand,
                    currency: table.currency,
                    winners: updatedView.winners.map((w: any) => ({
                        seat: w.seat,
                        amount: w.amount,
                        hand: w.hand ? JSON.stringify(w.hand) : null,
                        handRank: w.handRank ?? null,
                    })),
                }),
                schedulePersistSnapshot({
                    tableId,
                    snapshot: {
                        handNumber: updatedView.handNumber,
                        players: updatedView.players,
                        buttonSeat: updatedView.buttonSeat,
                        timestamp: Date.now(),
                    },
                }),
                scheduleHandTransition({ tableId }, 4000),
            ])

            logger.info(
                { tableId, handId, handNumber: updatedView.handNumber, rake: rakeThisHand },
                'Timeout triggered hand finish — workers dispatched',
            )
        }
    })
}
