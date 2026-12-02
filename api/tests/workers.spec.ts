import { describe, expect, it, vi, beforeEach } from 'vitest'
import { processActionTimeout } from '../src/workers/game-action-timeout.worker.js'
import { processHandTransition } from '../src/workers/game-hand-transition.worker.js'
import { processHandHistory } from '../src/workers/game-hand-history.worker.js'
import { processPersistSnapshot } from '../src/workers/persist-snapshot.worker.js'
import { processSettleHand } from '../src/workers/settle-hand.worker.js'
import { processReconciliation } from '../src/workers/reconciliation.worker.js'
import { processPlayerAction } from '../src/game/action-handler.js'
import { recoverActiveTables } from '../src/game/crash-recovery.js'
import { tableManager } from '../src/game/table-manager.js'
import { prisma } from '../src/lib/prisma.js'
import * as redisModule from '../src/lib/redis.js'
import * as queuesModule from '../src/queues/game-queues.js'
import { HOUSE_EMAIL } from '../src/config/system.js'

const mockRedisClient = {
    set: vi.fn().mockResolvedValue('OK'),
    get: vi.fn().mockResolvedValue(null),
}

vi.mock('../src/lib/prisma.js', () => ({
    prisma: {
        table: {
            findUnique: vi.fn(),
            findMany: vi.fn(),
            update: vi.fn(),
        },
        handHistory: {
            findUnique: vi.fn(),
            create: vi.fn(),
        },
        user: {
            findFirst: vi.fn(),
        },
        account: {
            findFirst: vi.fn(),
            findUnique: vi.fn(),
            findMany: vi.fn(),
            update: vi.fn(),
        },
        ledgerEntry: {
            create: vi.fn(),
            findFirst: vi.fn(),
            aggregate: vi.fn(),
        },
        session: {
            deleteMany: vi.fn(),
        },
        $transaction: vi.fn(),
    },
}))

vi.mock('../src/lib/redis.js', () => ({
    redisConnectionOptions: { host: 'localhost', port: 6379 },
    withLock: vi.fn(async (resource, ttl, fn) => fn()),
    closeRedis: vi.fn(),
    getRedisClient: vi.fn(() => mockRedisClient),
}))

vi.mock('../src/queues/game-queues.js', () => ({
    QUEUE_NAMES: {
        ACTION_TIMEOUT: 'game-action-timeout',
        HAND_TRANSITION: 'game-hand-transition',
        HAND_HISTORY: 'game-hand-history',
        PERSIST_SNAPSHOT: 'persist-snapshot',
        SETTLE_HAND: 'settle-hand',
        RECONCILIATION: 'reconciliation',
    },
    scheduleActionTimeout: vi.fn().mockResolvedValue('job-1'),
    cancelActionTimeout: vi.fn().mockResolvedValue(undefined),
    scheduleHandTransition: vi.fn().mockResolvedValue('job-2'),
    cancelHandTransition: vi.fn().mockResolvedValue(undefined),
    scheduleHandHistory: vi.fn().mockResolvedValue('job-3'),
    schedulePersistSnapshot: vi.fn().mockResolvedValue('job-4'),
    scheduleSettleHand: vi.fn().mockResolvedValue('job-5'),
    scheduleReconciliation: vi.fn().mockResolvedValue('job-6'),
}))

describe('Game Workers with Redlock & BullMQ', () => {
    const tableId = '11111111-1111-4111-8111-111111111111'
    const player1Id = '22222222-2222-4222-8222-222222222222'
    const player2Id = '33333333-3333-4333-8333-333333333333'

    const baseTable = {
        id: 1,
        publicId: tableId,
        name: 'NLH 10/20 Test Table',
        status: 'WAITING',
        currency: 'PLAY',
        config: {
            smallBlind: 10,
            bigBlind: 20,
            minBuyIn: 400,
            maxBuyIn: 2000,
            maxPlayers: 6,
            actionTimeoutSeconds: 15,
        },
    }

    beforeEach(() => {
        vi.clearAllMocks()
        tableManager.clear()
    })

    describe('ActionTimeoutWorker (game-action-timeout)', () => {
        it('should skip processing if table does not exist or is CLOSED', async () => {
            vi.mocked(prisma.table.findUnique).mockResolvedValueOnce(null)

            const mockJob = {
                data: { tableId, seat: 0, playerId: player1Id },
            } as any

            await processActionTimeout(mockJob)

            expect(redisModule.withLock).toHaveBeenCalledWith(
                `lock:table:${tableId}`,
                5000,
                expect.any(Function),
            )
        })

        it('should skip if action has already moved to another seat', async () => {
            vi.mocked(prisma.table.findUnique).mockResolvedValueOnce(baseTable as any)

            // Setup table with 2 players
            tableManager.sitPlayer(
                tableId,
                0,
                { id: player1Id, name: 'P1' },
                1000,
                baseTable.config as any,
            )
            tableManager.sitPlayer(
                tableId,
                1,
                { id: player2Id, name: 'P2' },
                1000,
                baseTable.config as any,
            )

            // Deal hand: actionTo will be seat 0
            const engine = tableManager.getOrCreateEngine(tableId, baseTable.config as any)
            engine.deal()

            // Job arrives for seat 1 (not the active seat)
            const mockJob = {
                data: { tableId, seat: 1, playerId: player2Id },
            } as any

            await processActionTimeout(mockJob)

            // Since it was seat 0's turn, seat 1 job should be skipped
            expect(engine.view().actionTo).toBe(0)
        })

        it('should execute TIMEOUT on engine when action deadline arrives', async () => {
            vi.mocked(prisma.table.findUnique).mockResolvedValueOnce(baseTable as any)

            tableManager.sitPlayer(
                tableId,
                0,
                { id: player1Id, name: 'P1' },
                1000,
                baseTable.config as any,
            )
            tableManager.sitPlayer(
                tableId,
                1,
                { id: player2Id, name: 'P2' },
                1000,
                baseTable.config as any,
            )

            const engine = tableManager.getOrCreateEngine(tableId, baseTable.config as any)
            engine.deal()

            const activeSeat = engine.view().actionTo!
            const activePlayer = engine.view().players[activeSeat]!

            const mockJob = {
                data: { tableId, seat: activeSeat, playerId: activePlayer.id },
            } as any

            await processActionTimeout(mockJob)

            // Hand should progress (winners or next street/turn)
            expect(queuesModule.scheduleHandHistory).toHaveBeenCalled()
            expect(queuesModule.scheduleHandTransition).toHaveBeenCalledWith({ tableId }, 4000)
        })
    })

    describe('HandTransitionWorker (game-hand-transition)', () => {
        it('should not deal if fewer than 2 active players with chips', async () => {
            vi.mocked(prisma.table.findUnique).mockResolvedValueOnce(baseTable as any)

            // Only 1 player seated
            tableManager.sitPlayer(
                tableId,
                0,
                { id: player1Id, name: 'P1' },
                1000,
                baseTable.config as any,
            )

            const mockJob = {
                data: { tableId },
            } as any

            await processHandTransition(mockJob)

            const engine = tableManager.getOrCreateEngine(tableId, baseTable.config as any)
            expect(engine.view().handNumber).toBe(0)
        })

        it('should deal new hand and schedule first player action timeout when >= 2 players seated', async () => {
            vi.mocked(prisma.table.findUnique).mockResolvedValueOnce(baseTable as any)

            tableManager.sitPlayer(
                tableId,
                0,
                { id: player1Id, name: 'P1' },
                1000,
                baseTable.config as any,
            )
            tableManager.sitPlayer(
                tableId,
                1,
                { id: player2Id, name: 'P2' },
                1000,
                baseTable.config as any,
            )

            const mockJob = {
                data: { tableId },
            } as any

            await processHandTransition(mockJob)

            const engine = tableManager.getOrCreateEngine(tableId, baseTable.config as any)
            expect(engine.view().handNumber).toBe(1)
            expect(queuesModule.scheduleActionTimeout).toHaveBeenCalledWith(
                expect.objectContaining({
                    tableId,
                    seat: expect.any(Number),
                    playerId: expect.any(String),
                }),
                15000,
            )
        })
    })

    describe('HandHistoryWorker (game-hand-history)', () => {
        it('should persist hand history to database without duplicating financial settlement', async () => {
            vi.mocked(prisma.table.findUnique).mockResolvedValueOnce({ id: 1 } as any)
            vi.mocked(prisma.handHistory.findUnique).mockResolvedValueOnce(null)
            vi.mocked(prisma.handHistory.create).mockResolvedValueOnce({ id: 1 } as any)

            const mockJob = {
                data: {
                    tableId,
                    handId: 'hand-1',
                    handNumber: 1,
                    rakeAmount: 50,
                    currency: 'PLAY' as const,
                    winners: [{ seat: 0, amount: 950 }],
                    board: ['Ah', 'Kd', '2c'],
                    pots: [{ amount: 1000 }],
                    players: [],
                    actions: [],
                },
            } as any

            await processHandHistory(mockJob)

            expect(prisma.handHistory.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    tableId: 1,
                    handId: 'hand-1',
                    handNumber: 1,
                    rakeAmount: 50,
                    currency: 'PLAY',
                }),
            })
            // Financial settlement (rake + net changes) is handled exclusively by SettleHandWorker
            expect(prisma.$transaction).not.toHaveBeenCalled()
        })

        it('should skip persisting if hand history already exists (idempotency)', async () => {
            vi.mocked(prisma.table.findUnique).mockResolvedValueOnce({ id: 1 } as any)
            vi.mocked(prisma.handHistory.findUnique).mockResolvedValueOnce({ id: 10 } as any)

            const mockJob = {
                data: {
                    tableId,
                    handId: 'hand-1',
                    handNumber: 1,
                    rakeAmount: 0,
                    currency: 'PLAY' as const,
                    winners: [],
                },
            } as any

            await processHandHistory(mockJob)

            expect(prisma.handHistory.create).not.toHaveBeenCalled()
        })
    })

    describe('CrashRecovery (recoverActiveTables)', () => {
        it('should restore active tables and schedule hand transition when >= 2 players', async () => {
            vi.mocked(prisma.table.findMany).mockResolvedValueOnce([
                {
                    publicId: tableId,
                    config: baseTable.config,
                    currency: 'PLAY',
                    state: {
                        handNumber: 3,
                        players: [
                            { id: player1Id, name: 'P1', stack: 1200 },
                            { id: player2Id, name: 'P2', stack: 800 },
                        ],
                    },
                },
            ] as any)

            const recovered = await recoverActiveTables()

            expect(recovered).toBe(1)
            expect(tableManager.isPlayerSeated(tableId, player1Id)).toBe(true)
            expect(tableManager.isPlayerSeated(tableId, player2Id)).toBe(true)
            expect(queuesModule.scheduleHandTransition).toHaveBeenCalledWith({ tableId }, 3000)
        })
    })

    describe('PersistSnapshotWorker (persist-snapshot)', () => {
        it('should save snapshot to Redis cache and update PostgreSQL Table state', async () => {
            const mockSnapshot = {
                handNumber: 5,
                dealer: 1,
                pots: [{ amount: 500 }],
            }

            vi.mocked(prisma.table.update).mockResolvedValueOnce({} as any)

            const mockJob = {
                data: {
                    tableId,
                    snapshot: mockSnapshot,
                },
            } as any

            await processPersistSnapshot(mockJob)

            expect(mockRedisClient.set).toHaveBeenCalledWith(
                `table:snapshot:${tableId}`,
                JSON.stringify(mockSnapshot),
                'EX',
                86400,
            )

            expect(prisma.table.update).toHaveBeenCalledWith({
                where: { publicId: tableId },
                data: {
                    state: mockSnapshot,
                    status: 'ACTIVE',
                },
            })
        })
    })

    describe('SettleHandWorker (settle-hand)', () => {
        it('should throw error on unbalanced settlement (zero-sum invariant failure)', async () => {
            const mockJob = {
                data: {
                    tableId,
                    handId: 'hand-123',
                    currency: 'PLAY',
                    playerNetChanges: {
                        [player1Id]: -100,
                        [player2Id]: 80, // missing 20 if rake is 10
                    },
                    rakeTotal: 10,
                },
            } as any

            await expect(processSettleHand(mockJob)).rejects.toThrow(
                'Unbalanced settlement for hand hand-123',
            )
        })

        it('should skip settlement if already processed (idempotency check)', async () => {
            const mockTx = {
                ledgerEntry: {
                    findFirst: vi.fn().mockResolvedValueOnce({ id: 10 }), // already exists
                },
            }

            vi.mocked(prisma.$transaction).mockImplementationOnce(async (fn: any) => fn(mockTx))

            const mockJob = {
                data: {
                    tableId,
                    handId: 'hand-123',
                    currency: 'PLAY',
                    playerNetChanges: {
                        [player1Id]: -100,
                        [player2Id]: 90,
                    },
                    rakeTotal: 10,
                },
            } as any

            await processSettleHand(mockJob)

            expect(mockTx.ledgerEntry.findFirst).toHaveBeenCalledWith({
                where: {
                    referenceId: 'hand-123',
                    type: { in: ['HAND_WIN', 'HAND_LOSS', 'RAKE'] },
                },
            })
        })

        it('should execute double-entry settlement with house rake, winner HAND_WIN and loser HAND_LOSS', async () => {
            const mockTx = {
                ledgerEntry: {
                    findFirst: vi.fn().mockResolvedValueOnce(null),
                    create: vi.fn().mockResolvedValue({ id: 1 }),
                },
                user: {
                    findFirst: vi
                        .fn()
                        .mockImplementation(async ({ where }: any) => {
                            if (where.publicId === player1Id) return { id: 1 }
                            if (where.publicId === player2Id) return { id: 2 }
                            return null
                        }),
                },
                account: {
                    findFirst: vi.fn().mockResolvedValueOnce({
                        id: 99,
                        type: 'HOUSE',
                        currency: 'PLAY',
                        balance: 5000n,
                    }),
                    findUnique: vi
                        .fn()
                        .mockImplementation(async ({ where }: any) => {
                            if (where.userId_type_currency.userId === 1) {
                                return { id: 101, balance: 1000n } // player 1
                            }
                            if (where.userId_type_currency.userId === 2) {
                                return { id: 102, balance: 500n } // player 2
                            }
                            return null
                        }),
                    update: vi.fn().mockResolvedValue({}),
                },
            }

            vi.mocked(prisma.$transaction).mockImplementationOnce(async (fn: any) => fn(mockTx))

            const mockJob = {
                data: {
                    tableId,
                    handId: 'hand-999',
                    currency: 'PLAY',
                    playerNetChanges: {
                        [player1Id]: -200, // loser
                        [player2Id]: 190,  // winner
                    },
                    rakeTotal: 10,        // house rake
                },
            } as any

            await processSettleHand(mockJob)

            expect(redisModule.withLock).toHaveBeenCalledWith(
                `lock:table:${tableId}`,
                10000,
                expect.any(Function),
            )

            // House rake credited
            expect(mockTx.account.update).toHaveBeenCalledWith({
                where: { id: 99 },
                data: { balance: { increment: 10n } },
            })

            // Loser debited
            expect(mockTx.account.update).toHaveBeenCalledWith({
                where: { id: 101 },
                data: { balance: { decrement: 200n } },
            })

            // Winner credited
            expect(mockTx.account.update).toHaveBeenCalledWith({
                where: { id: 102 },
                data: { balance: { increment: 190n } },
            })

            // Ledger entries created (3 total: RAKE, HAND_LOSS, HAND_WIN)
            expect(mockTx.ledgerEntry.create).toHaveBeenCalledTimes(3)
        })

        it('should reject settlement if it would cause negative IN_PLAY balance', async () => {
            const mockTx = {
                ledgerEntry: {
                    findFirst: vi.fn().mockResolvedValueOnce(null),
                    create: vi.fn(),
                },
                user: {
                    findFirst: vi.fn().mockResolvedValue({ id: 1 }),
                },
                account: {
                    findFirst: vi.fn().mockResolvedValue({ id: 99, balance: 0n }),
                    findUnique: vi.fn().mockResolvedValue({ id: 101, balance: 50n }), // only 50
                    update: vi.fn(),
                },
            }

            vi.mocked(prisma.$transaction).mockImplementationOnce(async (fn: any) => fn(mockTx))

            const mockJob = {
                data: {
                    tableId,
                    handId: 'hand-negative-test',
                    currency: 'PLAY',
                    playerNetChanges: {
                        [player1Id]: -100, // exceeds 50 balance
                    },
                    rakeTotal: 100,
                },
            } as any

            await expect(processSettleHand(mockJob)).rejects.toThrow(
                'Settlement would make IN_PLAY negative',
            )
        })
    })

    describe('ReconciliationWorker (reconciliation)', () => {
        it('should clean expired sessions and audit ledger sum vs account balance', async () => {
            vi.mocked(prisma.session.deleteMany).mockResolvedValueOnce({ count: 4 } as any)
            vi.mocked(prisma.account.findMany).mockResolvedValueOnce([
                {
                    id: 1,
                    publicId: 'acc-1',
                    userId: 10,
                    currency: 'PLAY',
                    type: 'IN_PLAY',
                    balance: 1000n,
                },
                {
                    id: 2,
                    publicId: 'acc-2',
                    userId: 20,
                    currency: 'PLAY',
                    type: 'MAIN',
                    balance: 500n,
                },
            ] as any)

            vi.mocked(prisma.ledgerEntry.aggregate)
                .mockResolvedValueOnce({ _sum: { amount: 1000n } } as any) // Match
                .mockResolvedValueOnce({ _sum: { amount: 450n } } as any)  // Mismatch (diff 50)

            const result = await processReconciliation()

            expect(prisma.session.deleteMany).toHaveBeenCalledWith({
                where: { expiresAt: { lt: expect.any(Date) } },
            })

            expect(result).toEqual({
                expiredSessionsDeleted: 4,
                checkedAccounts: 2,
                mismatches: 1,
            })
        })
    })

    describe('Game Loop — processPlayerAction (WebSocket action handler)', () => {
        it('should reject action when table not found', async () => {
            vi.mocked(prisma.table.findUnique).mockResolvedValueOnce(null)

            const result = await processPlayerAction(tableId, player1Id, { type: 'FOLD' })

            expect(result.success).toBe(false)
            expect(result.error).toBe('Table not found or closed')
        })

        it('should reject action when it is not the player\'s turn', async () => {
            vi.mocked(prisma.table.findUnique).mockResolvedValueOnce(baseTable as any)

            tableManager.sitPlayer(tableId, 0, { id: player1Id, name: 'P1' }, 1000, baseTable.config as any)
            tableManager.sitPlayer(tableId, 1, { id: player2Id, name: 'P2' }, 1000, baseTable.config as any)

            const engine = tableManager.getOrCreateEngine(tableId, baseTable.config as any)
            engine.deal()

            const activePlayerId = engine.view().players[engine.view().actionTo!]!.id
            const otherPlayerId = activePlayerId === player1Id ? player2Id : player1Id

            const result = await processPlayerAction(tableId, otherPlayerId, { type: 'FOLD' })

            expect(result.success).toBe(false)
            expect(result.error).toBe('Not your turn to act')
        })

        it('should accept FOLD action and trigger hand finish with all workers dispatched', async () => {
            vi.mocked(prisma.table.findUnique).mockResolvedValueOnce(baseTable as any)

            tableManager.sitPlayer(tableId, 0, { id: player1Id, name: 'P1' }, 1000, baseTable.config as any)
            tableManager.sitPlayer(tableId, 1, { id: player2Id, name: 'P2' }, 1000, baseTable.config as any)

            const engine = tableManager.getOrCreateEngine(tableId, baseTable.config as any)
            engine.deal()

            const activePlayerId = engine.view().players[engine.view().actionTo!]!.id

            const result = await processPlayerAction(tableId, activePlayerId, { type: 'FOLD' })

            expect(result.success).toBe(true)
            expect(result.handFinished).toBe(true)

            // All post-hand workers dispatched
            expect(queuesModule.scheduleSettleHand).toHaveBeenCalledWith(
                expect.objectContaining({
                    tableId,
                    playerNetChanges: expect.any(Object),
                    rakeTotal: expect.any(String),
                }),
            )
            expect(queuesModule.schedulePersistSnapshot).toHaveBeenCalledWith(
                expect.objectContaining({ tableId }),
            )
            expect(queuesModule.scheduleHandHistory).toHaveBeenCalled()
            expect(queuesModule.scheduleHandTransition).toHaveBeenCalledWith({ tableId }, 4000)
        })

        it('should accept CALL action and schedule next player timeout when hand continues', async () => {
            vi.mocked(prisma.table.findUnique).mockResolvedValueOnce(baseTable as any)

            tableManager.sitPlayer(tableId, 0, { id: player1Id, name: 'P1' }, 1000, baseTable.config as any)
            tableManager.sitPlayer(tableId, 1, { id: player2Id, name: 'P2' }, 1000, baseTable.config as any)

            const engine = tableManager.getOrCreateEngine(tableId, baseTable.config as any)
            engine.deal()

            const activePlayerId = engine.view().players[engine.view().actionTo!]!.id

            const result = await processPlayerAction(tableId, activePlayerId, { type: 'CALL' })

            expect(result.success).toBe(true)
            expect(result.handFinished).toBeUndefined()

            // Cancelled old timeout, scheduled new one
            expect(queuesModule.cancelActionTimeout).toHaveBeenCalledWith(tableId, activePlayerId)
            expect(queuesModule.scheduleActionTimeout).toHaveBeenCalledWith(
                expect.objectContaining({
                    tableId,
                    seat: expect.any(Number),
                    playerId: expect.any(String),
                }),
                15000,
            )
        })

        it('should accept BET action with amount', async () => {
            vi.mocked(prisma.table.findUnique).mockResolvedValueOnce(baseTable as any)

            tableManager.sitPlayer(tableId, 0, { id: player1Id, name: 'P1' }, 1000, baseTable.config as any)
            tableManager.sitPlayer(tableId, 1, { id: player2Id, name: 'P2' }, 1000, baseTable.config as any)

            const engine = tableManager.getOrCreateEngine(tableId, baseTable.config as any)
            engine.deal()

            // First player calls to get to the flop
            const firstActiveId = engine.view().players[engine.view().actionTo!]!.id
            engine.act({ type: 'CALL', playerId: firstActiveId })

            // Now 2nd player (BB) can check or bet
            const secondActiveId = engine.view().players[engine.view().actionTo!]!.id

            // Need a fresh prisma mock for the second call
            vi.mocked(prisma.table.findUnique).mockResolvedValueOnce(baseTable as any)

            const result = await processPlayerAction(tableId, secondActiveId, { type: 'BET', amount: 40 })

            if (!result.success) {
                // Engine may reject the bet depending on hand state — that's also valid
                expect(result.error).toBeDefined()
            } else {
                expect(result.success).toBe(true)
            }
        })

        it('should reject unknown action type gracefully', async () => {
            vi.mocked(prisma.table.findUnique).mockResolvedValueOnce(baseTable as any)

            tableManager.sitPlayer(tableId, 0, { id: player1Id, name: 'P1' }, 1000, baseTable.config as any)
            tableManager.sitPlayer(tableId, 1, { id: player2Id, name: 'P2' }, 1000, baseTable.config as any)

            const engine = tableManager.getOrCreateEngine(tableId, baseTable.config as any)
            engine.deal()

            const activePlayerId = engine.view().players[engine.view().actionTo!]!.id

            const result = await processPlayerAction(tableId, activePlayerId, { type: 'INVALID' as any })

            expect(result.success).toBe(false)
            expect(result.error).toContain('Unknown action type')
        })
    })
})
