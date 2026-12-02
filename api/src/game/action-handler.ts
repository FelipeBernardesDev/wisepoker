import { ActionType, PokerEngine } from '@pokertools/engine'
import { tableManager } from './table-manager.js'
import { withLock } from '@/lib/redis.js'
import { prisma } from '@/lib/prisma.js'
import { TableConfig } from '@/http/schemas/table/index.js'
import {
    cancelActionTimeout,
    scheduleActionTimeout,
    scheduleHandHistory,
    scheduleHandTransition,
    schedulePersistSnapshot,
    scheduleSettleHand,
} from '@/queues/game-queues.js'
import { logger } from '@/lib/logger.js'

/** Actions a player can send via WebSocket */
export type PlayerActionType = 'FOLD' | 'CHECK' | 'CALL' | 'BET' | 'RAISE' | 'ALL_IN' | 'SHOW' | 'MUCK' | 'TIME_BANK'

export interface PlayerAction {
    type: PlayerActionType
    amount?: number
}

/** Result returned from processing an action */
export interface ActionResult {
    success: boolean
    error?: string
    handFinished?: boolean
}

const ACTION_MAP: Record<PlayerActionType, ActionType> = {
    FOLD: ActionType.FOLD,
    CHECK: ActionType.CHECK,
    CALL: ActionType.CALL,
    BET: ActionType.BET,
    RAISE: ActionType.RAISE,
    ALL_IN: ActionType.BET, // ALL_IN is a BET/RAISE with full stack
    SHOW: ActionType.SHOW,
    MUCK: ActionType.MUCK,
    TIME_BANK: ActionType.TIME_BANK,
}

/**
 * Processes a player action on a poker table with distributed locking.
 *
 * Full game loop:
 * 1. Acquire Redlock on `lock:table:${tableId}`
 * 2. Validate it's this player's turn
 * 3. Execute the action on the PokerEngine
 * 4. Cancel the previous action timeout
 * 5. Broadcast updated state to all WebSocket clients
 * 6. If hand continues → schedule next player's timeout
 * 7. If hand finished → calculate net changes, dispatch settle-hand,
 *    persist-snapshot, hand-history, and hand-transition workers
 */
export async function processPlayerAction(
    tableId: string,
    playerId: string,
    action: PlayerAction,
): Promise<ActionResult> {
    return withLock(`lock:table:${tableId}`, 5000, async () => {
        // 1. Fetch table from DB for config & currency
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
            return { success: false, error: 'Table not found or closed' }
        }

        const config = table.config as unknown as TableConfig
        const engine = tableManager.getOrCreateEngine(tableId, config)
        const view = engine.view()

        // 2. Validate it's this player's turn
        if (view.actionTo === null || view.actionTo === undefined) {
            return { success: false, error: 'No action expected right now' }
        }

        const activePlayer = view.players[view.actionTo]
        if (!activePlayer || activePlayer.id !== playerId) {
            return { success: false, error: 'Not your turn to act' }
        }

        // 3. Map and build engine action
        const engineActionType = ACTION_MAP[action.type]
        if (!engineActionType) {
            return { success: false, error: `Unknown action type: ${action.type}` }
        }

        // Capture pre-action stacks for net change calculation
        const preActionStacks: Record<string, number> = {}
        for (const p of view.players) {
            if (p) {
                preActionStacks[p.id] = p.stack
            }
        }

        // Build engine action payload
        const engineAction: Record<string, any> = {
            type: engineActionType,
            playerId,
        }

        // Handle ALL_IN: use the player's full remaining stack as bet amount
        if (action.type === 'ALL_IN') {
            engineAction.amount = activePlayer.stack
        } else if (action.amount !== undefined && (action.type === 'BET' || action.type === 'RAISE')) {
            engineAction.amount = action.amount
        }

        // 4. Execute action on the engine
        try {
            engine.act(engineAction)
        } catch (err: any) {
            logger.warn({ err, tableId, playerId, action }, 'Engine rejected player action')
            return { success: false, error: err.message || 'Invalid action' }
        }

        // 5. Cancel the previous timeout for this player
        await cancelActionTimeout(tableId, playerId).catch(() => {})

        const updatedView = engine.view()

        // 6. Broadcast action event + updated state to all WebSocket clients
        tableManager.broadcastEvent(tableId, {
            type: 'ACTION_EXECUTED',
            tableId,
            action: {
                type: action.type,
                seat: view.actionTo,
                playerId,
                amount: action.amount,
            },
        })
        tableManager.broadcastTableUpdate(tableId, config)

        // 7. Check if hand finished (winners determined)
        if (updatedView.winners && updatedView.winners.length > 0) {
            const startStacks = tableManager.getHandStartStacks(tableId) ?? preActionStacks
            return await handleHandFinished(tableId, table.currency, updatedView, startStacks)
        }

        // 8. Hand continues → schedule next player's action timeout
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

        return { success: true }
    })
}

/**
 * Handle hand completion: calculate net changes, dispatch workers.
 */
export async function handleHandFinished(
    tableId: string,
    currency: string,
    view: ReturnType<PokerEngine['view']>,
    preHandStacks: Record<string, number>,
): Promise<ActionResult> {
    const handId = view.handId ?? String(view.handNumber)
    const rakeThisHand = view.rakeThisHand ?? 0

    // Broadcast HAND_FINISHED event
    tableManager.broadcastEvent(tableId, {
        type: 'HAND_FINISHED',
        tableId,
        handNumber: view.handNumber,
        winners: view.winners,
        board: view.board,
        pots: view.pots,
        rake: rakeThisHand,
    })

    // Calculate player net changes (post-hand stack - pre-hand stack)
    // The sum of all net changes + rake must equal zero (zero-sum invariant)
    const playerNetChanges: Record<string, string> = {}
    for (const p of view.players) {
        if (!p) continue
        const preStack = preHandStacks[p.id]
        if (preStack === undefined) continue
        const netChange = p.stack - preStack
        if (netChange !== 0) {
            playerNetChanges[p.id] = String(netChange)
        }
    }

    // Dispatch workers in parallel (fire and forget - they retry on their own)
    const dispatches = [
        // 1. Financial settlement (double-entry ledger update of IN_PLAY balances + house rake)
        scheduleSettleHand({
            tableId,
            handId,
            currency: currency as 'PLAY' | 'USD',
            playerNetChanges,
            rakeTotal: String(rakeThisHand),
        }),

        // 2. Hand history / audit log
        scheduleHandHistory({
            tableId,
            handId,
            handNumber: view.handNumber,
            rakeAmount: rakeThisHand,
            currency: currency as 'PLAY' | 'USD',
            winners: view.winners.map((w: any) => ({
                seat: w.seat,
                amount: w.amount,
                hand: w.hand ? JSON.stringify(w.hand) : null,
                handRank: w.handRank ?? null,
            })),
            board: view.board ?? [],
            pots: view.pots ?? [],
            players: view.players?.map((p: any) =>
                p ? { id: p.id, name: p.name, seat: view.players.indexOf(p), stack: p.stack } : null,
            ) ?? [],
            actions: view.actionHistory ?? [],
        }),

        // 3. Write-behind snapshot persistence (Redis + PostgreSQL)
        schedulePersistSnapshot({
            tableId,
            snapshot: {
                handNumber: view.handNumber,
                players: view.players,
                buttonSeat: view.buttonSeat,
                timestamp: Date.now(),
            },
        }),

        // 4. Deal next hand after 4s pause
        scheduleHandTransition({ tableId }, 4000),
    ]

    await Promise.allSettled(dispatches).then((results) => {
        for (const r of results) {
            if (r.status === 'rejected') {
                logger.error({ err: r.reason, tableId }, 'Failed to dispatch post-hand worker')
            }
        }
    })

    logger.info(
        {
            tableId,
            handId,
            handNumber: view.handNumber,
            rake: rakeThisHand,
            winnersCount: view.winners.length,
        },
        'Hand finished — workers dispatched',
    )

    return { success: true, handFinished: true }
}
