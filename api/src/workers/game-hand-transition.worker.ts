import { Job } from 'bullmq'
import {
    HandTransitionJobData,
    scheduleActionTimeout,
} from '@/queues/game-queues.js'
import { withLock } from '@/lib/redis.js'
import { prisma } from '@/lib/prisma.js'
import { tableManager } from '@/game/table-manager.js'
import { TableConfig } from '@/http/schemas/table/index.js'
import { logger } from '@/lib/logger.js'

export async function processHandTransition(job: Job<HandTransitionJobData>): Promise<void> {
    const { tableId } = job.data

    logger.info({ tableId }, 'Processing hand transition job')

    await withLock(`lock:table:${tableId}`, 5000, async () => {
        const table = await prisma.table.findUnique({
            where: { publicId: tableId },
            select: {
                publicId: true,
                config: true,
                status: true,
            },
        })

        if (!table || table.status === 'CLOSED') {
            return
        }

        const config = table.config as unknown as TableConfig
        const engine = tableManager.getOrCreateEngine(tableId, config)
        const view = engine.view()

        // Check active seated players with chips > 0
        const activePlayers = view.players.filter(
            (p) => p !== null && p !== undefined && p.stack > 0,
        )

        if (activePlayers.length < 2) {
            logger.info(
                { tableId, activeCount: activePlayers.length },
                'Not enough active players with chips to deal next hand',
            )
            return
        }

        try {
            tableManager.recordHandStartStacks(tableId)
            engine.deal()
            logger.info({ tableId, handNumber: engine.view().handNumber }, 'Dealt new hand')
        } catch (err: any) {
            logger.error({ err, tableId }, 'Failed to deal new hand')
            return
        }

        // Broadcast to WebSocket clients
        tableManager.broadcastTableUpdate(tableId, config)
        tableManager.broadcastEvent(tableId, {
            type: 'HAND_DEALT',
            tableId,
            handNumber: engine.view().handNumber,
        })

        const newView = engine.view()
        if (newView.actionTo !== null && newView.actionTo !== undefined) {
            const firstPlayer = newView.players[newView.actionTo]
            if (firstPlayer) {
                const timeoutMs = (config.actionTimeoutSeconds ?? 15) * 1000
                await scheduleActionTimeout(
                    {
                        tableId,
                        seat: newView.actionTo,
                        playerId: firstPlayer.id,
                    },
                    timeoutMs,
                )
            }
        }
    })
}
