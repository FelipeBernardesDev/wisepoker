import { Job } from 'bullmq'
import {
    ActionTimeoutJobData,
    scheduleActionTimeout,
} from '@/queues/game-queues.js'
import { withLock } from '@/lib/redis.js'
import { prisma } from '@/lib/prisma.js'
import { tableManager } from '@/game/table-manager.js'
import { handleHandFinished } from '@/game/action-handler.js'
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

        // Capture pre-action stacks as fallback if hand wasn't started via transition worker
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

        // If hand has completed (winners determined)
        if (updatedView.winners && updatedView.winners.length > 0) {
            const startStacks = tableManager.getHandStartStacks(tableId) ?? preActionStacks
            await handleHandFinished(tableId, table.currency, updatedView, startStacks)
            return
        }

        // If another player must act next
        if (updatedView.actionTo !== null && updatedView.actionTo !== undefined) {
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
    })
}
