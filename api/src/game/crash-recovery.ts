import { prisma } from '@/lib/prisma.js'
import { tableManager } from '@/game/table-manager.js'
import { TableConfig } from '@/http/schemas/table/index.js'
import { scheduleHandTransition } from '@/queues/game-queues.js'
import { logger } from '@/lib/logger.js'

/**
 * Crash Recovery
 *
 * On server startup, reloads all ACTIVE tables from the database into the TableManager.
 * Uses the `Table.state` JSON snapshot (persisted by persist-snapshot.worker)
 * to restore player seats and stacks. Schedules a hand transition if enough players are present.
 */
export async function recoverActiveTables(): Promise<number> {
    const activeTables = await prisma.table.findMany({
        where: { status: 'ACTIVE' },
        select: {
            publicId: true,
            config: true,
            currency: true,
            state: true,
        },
    })

    if (activeTables.length === 0) {
        logger.info('No active tables found for crash recovery')
        return 0
    }

    let recovered = 0

    for (const table of activeTables) {
        try {
            const config = table.config as unknown as TableConfig
            const state = table.state as Record<string, any> | null

            // Create the engine for this table
            const engine = tableManager.getOrCreateEngine(table.publicId, config)

            // Restore player seats from the saved snapshot
            if (state?.players && Array.isArray(state.players)) {
                for (let seat = 0; seat < state.players.length; seat++) {
                    const p = state.players[seat]
                    if (p && p.id && p.name && p.stack > 0) {
                        try {
                            engine.sit(seat, p.id, p.name, p.stack)
                        } catch {
                            // Player may already be seated or seat conflict — skip
                        }
                    }
                }
            }

            const view = engine.view()
            const activePlayers = view.players.filter(
                (p) => p !== null && p !== undefined && p.stack > 0,
            )

            if (activePlayers.length >= 2) {
                // Schedule a new hand to start after a short delay
                await scheduleHandTransition({ tableId: table.publicId }, 3000).catch(() => {})
            }

            recovered++
            logger.info(
                {
                    tableId: table.publicId,
                    playersRestored: activePlayers.length,
                    handNumber: state?.handNumber ?? 0,
                },
                'Table recovered from crash snapshot',
            )
        } catch (err) {
            logger.error({ err, tableId: table.publicId }, 'Failed to recover table from snapshot')
        }
    }

    logger.info({ recovered, total: activeTables.length }, 'Crash recovery completed')
    return recovered
}
