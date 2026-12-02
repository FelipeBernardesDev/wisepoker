import {
    BadRequestError,
    ConflictError,
    InsufficientFundsError,
    NotFoundError,
} from '@/errors/index.js'
import { CreateTableInput, ListTablesQuery, TableConfig } from '@/http/schemas/table/index.js'
import { prisma } from '@/lib/prisma.js'
import { PokerEngine } from '@pokertools/engine'
import { randomUUID } from 'node:crypto'
import { tableManager } from '@/game/table-manager.js'
import { scheduleHandTransition, schedulePersistSnapshot } from '@/queues/game-queues.js'
import { logger } from '@/lib/logger.js'

export async function createTableService(data: CreateTableInput) {
    const { name, currency, config } = data

    // Valida a configuração contra a engine do @pokertools/engine
    new PokerEngine({
        smallBlind: config.smallBlind,
        bigBlind: config.bigBlind,
        maxPlayers: config.maxPlayers,
        ante: config.ante,
        rakePercent: config.rakePercent,
        rakeCap: config.rakeCap,
        timeBankSeconds: config.timeBankSeconds,
        timeBankDeductionSeconds: config.timeBankDeductionSeconds,
    })

    const table = await prisma.table.create({
        data: {
            name,
            currency,
            status: 'WAITING',
            config,
        },
        select: {
            publicId: true,
            name: true,
            status: true,
            currency: true,
            config: true,
            createdAt: true,
            updatedAt: true,
        },
    })

    return {
        id: table.publicId,
        name: table.name,
        status: table.status,
        currency: table.currency,
        config: table.config as CreateTableInput['config'],
        createdAt: table.createdAt,
        updatedAt: table.updatedAt,
    }
}

export async function getTableService(id: string) {
    const table = await prisma.table.findUnique({
        where: { publicId: id },
        select: {
            publicId: true,
            name: true,
            status: true,
            currency: true,
            config: true,
            createdAt: true,
            updatedAt: true,
        },
    })

    if (!table) {
        throw new NotFoundError('Table not found')
    }

    return {
        id: table.publicId,
        name: table.name,
        status: table.status,
        currency: table.currency,
        config: table.config as CreateTableInput['config'],
        createdAt: table.createdAt,
        updatedAt: table.updatedAt,
    }
}

export async function listTablesService(query: ListTablesQuery) {
    const { page, limit, status, currency } = query

    const where = {
        ...(status ? { status } : {}),
        ...(currency ? { currency } : {}),
    }

    const [total, tables] = await prisma.$transaction([
        prisma.table.count({ where }),
        prisma.table.findMany({
            where,
            take: limit,
            skip: (page - 1) * limit,
            orderBy: { createdAt: 'desc' },
            select: {
                publicId: true,
                name: true,
                status: true,
                currency: true,
                config: true,
                createdAt: true,
                updatedAt: true,
            },
        }),
    ])

    return {
        tables: tables.map((table) => ({
            id: table.publicId,
            name: table.name,
            status: table.status,
            currency: table.currency,
            config: table.config as CreateTableInput['config'],
            createdAt: table.createdAt,
            updatedAt: table.updatedAt,
        })),
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    }
}

export interface BuyInInput {
    tableId: string
    userId: string
    amount: number
    seat?: number
}

export async function buyInService({ tableId, userId, amount, seat }: BuyInInput) {
    const table = await prisma.table.findUnique({
        where: { publicId: tableId },
        select: {
            publicId: true,
            status: true,
            currency: true,
            config: true,
        },
    })

    if (!table) {
        throw new NotFoundError('Table not found')
    }

    if (table.status === 'CLOSED') {
        throw new BadRequestError('Table is closed')
    }

    const config = table.config as unknown as TableConfig

    if (amount < config.minBuyIn || amount > config.maxBuyIn) {
        throw new BadRequestError(
            `Buy-in amount must be between ${config.minBuyIn} and ${config.maxBuyIn}`,
        )
    }

    if (tableManager.isPlayerSeated(tableId, userId)) {
        throw new ConflictError('Player is already seated at this table')
    }

    let targetSeat: number
    if (seat !== undefined) {
        if (seat < 0 || seat >= config.maxPlayers) {
            throw new BadRequestError(`Seat must be between 0 and ${config.maxPlayers - 1}`)
        }
        if (tableManager.isSeatOccupied(tableId, seat, config)) {
            throw new ConflictError(`Seat ${seat} is already occupied`)
        }
        targetSeat = seat
    } else {
        targetSeat = tableManager.findAvailableSeat(tableId, config.maxPlayers, config)
    }

    return await prisma.$transaction(async (tx) => {
        const user = await tx.user.findUnique({
            where: { publicId: userId },
            select: { id: true, userName: true },
        })

        if (!user) {
            throw new NotFoundError('User not found')
        }

        const mainAccount = await tx.account.findUnique({
            where: {
                userId_type_currency: {
                    userId: user.id,
                    type: 'MAIN',
                    currency: table.currency,
                },
            },
        })

        if (!mainAccount) {
            throw new NotFoundError('Main account not found')
        }

        const amountBigInt = BigInt(amount)

        if (mainAccount.balance < amountBigInt) {
            throw new InsufficientFundsError('Insufficient funds for buy-in')
        }

        const inPlayAccount = await tx.account.findUnique({
            where: {
                userId_type_currency: {
                    userId: user.id,
                    type: 'IN_PLAY',
                    currency: table.currency,
                },
            },
        })

        if (!inPlayAccount) {
            throw new NotFoundError('In-play account not found')
        }

        const updatedMainAccount = await tx.account.update({
            where: { id: mainAccount.id },
            data: { balance: { decrement: amountBigInt } },
        })

        const updatedInPlayAccount = await tx.account.update({
            where: { id: inPlayAccount.id },
            data: { balance: { increment: amountBigInt } },
        })

        const transactionId = randomUUID()

        await tx.ledgerEntry.createMany({
            data: [
                {
                    accountId: mainAccount.id,
                    transactionId,
                    amount: -amountBigInt,
                    type: 'BUY_IN',
                    referenceId: table.publicId,
                },
                {
                    accountId: inPlayAccount.id,
                    transactionId,
                    amount: amountBigInt,
                    type: 'BUY_IN',
                    referenceId: table.publicId,
                },
            ],
        })

        // Senta o jogador na engine da mesa
        tableManager.sitPlayer(
            tableId,
            targetSeat,
            { id: userId, name: user.userName },
            amount,
            config,
        )

        // Notifica clientes conectados via WebSocket
        tableManager.broadcastTableUpdate(tableId, config)
        tableManager.broadcastEvent(tableId, {
            type: 'PLAYER_SEATED',
            tableId,
            player: {
                id: userId,
                name: user.userName,
                seat: targetSeat,
                stack: amount,
            },
        })

        // Se houver >= 2 jogadores com fichas e nenhuma mão ativa, agenda início da mão
        const view = tableManager.getView(tableId, config)
        const activePlayers = view.players.filter((p) => p !== null && p !== undefined && p.stack > 0)
        if (activePlayers.length >= 2 && (view.actionTo === null || view.actionTo === undefined)) {
            scheduleHandTransition({ tableId }, 2000).catch((err) => {
                logger.warn({ err, tableId }, 'Failed to schedule initial hand transition after buy-in')
            })
        }

        // Persiste snapshot da mesa em background
        schedulePersistSnapshot({
            tableId,
            snapshot: {
                handNumber: view.handNumber,
                players: view.players,
                buttonSeat: view.buttonSeat,
                timestamp: Date.now(),
            },
        }).catch((err) => {
            logger.warn({ err, tableId }, 'Failed to schedule snapshot persistence after buy-in')
        })

        return {
            transactionId,
            tableId: table.publicId,
            seat: targetSeat,
            amount: amountBigInt,
            currency: table.currency,
            mainBalance: updatedMainAccount.balance,
            inPlayBalance: updatedInPlayAccount.balance,
        }
    })
}

export interface LeaveTableInput {
    tableId: string
    userId: string
}

export async function leaveTableService({ tableId, userId }: LeaveTableInput) {
    const table = await prisma.table.findUnique({
        where: { publicId: tableId },
        select: {
            publicId: true,
            status: true,
            currency: true,
            config: true,
        },
    })

    if (!table) {
        throw new NotFoundError('Table not found')
    }

    const seatedPlayer = tableManager.getSeatedPlayer(tableId, userId)
    if (!seatedPlayer) {
        throw new BadRequestError('Player is not seated at this table')
    }

    // Prevent leaving during an active hand where this player is involved
    const config = table.config as unknown as TableConfig
    const view = tableManager.getView(tableId, config)
    if (view.actionTo !== null && view.actionTo !== undefined && view.handNumber > 0) {
        // Check if this player is still active in the current hand
        const playerSeat = view.players.findIndex(
            (p) => p !== null && p !== undefined && p.id === userId,
        )
        const isActiveInHand = view.activePlayers?.includes(playerSeat) ?? true
        if (isActiveInHand) {
            throw new BadRequestError(
                'Cannot leave the table during an active hand. Wait for the hand to finish or fold first.',
            )
        }
    }

    const cashOutAmount = seatedPlayer.stack

    return await prisma.$transaction(async (tx) => {
        const user = await tx.user.findUnique({
            where: { publicId: userId },
            select: { id: true },
        })

        if (!user) {
            throw new NotFoundError('User not found')
        }

        const inPlayAccount = await tx.account.findUnique({
            where: {
                userId_type_currency: {
                    userId: user.id,
                    type: 'IN_PLAY',
                    currency: table.currency,
                },
            },
        })

        if (!inPlayAccount) {
            throw new NotFoundError('In-play account not found')
        }

        const mainAccount = await tx.account.findUnique({
            where: {
                userId_type_currency: {
                    userId: user.id,
                    type: 'MAIN',
                    currency: table.currency,
                },
            },
        })

        if (!mainAccount) {
            throw new NotFoundError('Main account not found')
        }

        const amountBigInt = BigInt(cashOutAmount)
        const transactionId = randomUUID()

        const updatedInPlayAccount = await tx.account.update({
            where: { id: inPlayAccount.id },
            data: { balance: { decrement: amountBigInt } },
        })

        const updatedMainAccount = await tx.account.update({
            where: { id: mainAccount.id },
            data: { balance: { increment: amountBigInt } },
        })

        await tx.ledgerEntry.createMany({
            data: [
                {
                    accountId: inPlayAccount.id,
                    transactionId,
                    amount: -amountBigInt,
                    type: 'CASH_OUT',
                    referenceId: table.publicId,
                },
                {
                    accountId: mainAccount.id,
                    transactionId,
                    amount: amountBigInt,
                    type: 'CASH_OUT',
                    referenceId: table.publicId,
                },
            ],
        })

        // Remove o jogador da mesa na engine
        tableManager.standPlayer(tableId, userId)

        // Notifica clientes conectados via WebSocket
        const config = table.config as unknown as TableConfig
        tableManager.broadcastTableUpdate(tableId, config)
        tableManager.broadcastEvent(tableId, {
            type: 'PLAYER_LEFT',
            tableId,
            userId,
        })

        const view = tableManager.getView(tableId, config)
        schedulePersistSnapshot({
            tableId,
            snapshot: {
                handNumber: view.handNumber,
                players: view.players,
                buttonSeat: view.buttonSeat,
                timestamp: Date.now(),
            },
        }).catch((err) => {
            logger.warn({ err, tableId }, 'Failed to schedule snapshot persistence after leave')
        })

        return {
            transactionId,
            tableId: table.publicId,
            amount: amountBigInt,
            currency: table.currency,
            mainBalance: updatedMainAccount.balance,
            inPlayBalance: updatedInPlayAccount.balance,
        }
    })
}

export interface GetTableStateInput {
    tableId: string
    userId?: string
}

export async function getTableStateService({ tableId, userId }: GetTableStateInput) {
    const table = await prisma.table.findUnique({
        where: { publicId: tableId },
        select: {
            publicId: true,
            name: true,
            status: true,
            currency: true,
            config: true,
        },
    })

    if (!table) {
        throw new NotFoundError('Table not found')
    }

    const config = table.config as unknown as TableConfig
    const state = tableManager.getView(table.publicId, config, userId)

    return {
        table: {
            id: table.publicId,
            name: table.name,
            status: table.status,
            currency: table.currency,
        },
        state,
    }
}

export interface GetHandHistoryInput {
    tableId: string
    page?: number
    limit?: number
}

export async function getHandHistoryService({ tableId, page = 1, limit = 20 }: GetHandHistoryInput) {
    const table = await prisma.table.findUnique({
        where: { publicId: tableId },
        select: { id: true, publicId: true },
    })

    if (!table) {
        throw new NotFoundError('Table not found')
    }

    const [hands, total] = await Promise.all([
        prisma.handHistory.findMany({
            where: { tableId: table.id },
            orderBy: { handNumber: 'desc' },
            skip: (page - 1) * limit,
            take: limit,
            select: {
                publicId: true,
                handId: true,
                handNumber: true,
                currency: true,
                rakeAmount: true,
                board: true,
                pots: true,
                winners: true,
                players: true,
                actions: true,
                createdAt: true,
            },
        }),
        prisma.handHistory.count({ where: { tableId: table.id } }),
    ])

    return {
        hands: hands.map((h) => ({
            id: h.publicId,
            handId: h.handId,
            handNumber: h.handNumber,
            currency: h.currency,
            rakeAmount: h.rakeAmount,
            board: h.board,
            pots: h.pots,
            winners: h.winners,
            players: h.players,
            actions: h.actions,
            createdAt: h.createdAt,
        })),
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    }
}
