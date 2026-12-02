import { Queue, QueueOptions } from 'bullmq'
import { redisConnectionOptions } from '@/lib/redis.js'
import { logger } from '@/lib/logger.js'

export const QUEUE_NAMES = {
    ACTION_TIMEOUT: 'game-action-timeout',
    HAND_TRANSITION: 'game-hand-transition',
    HAND_HISTORY: 'game-hand-history',
    PERSIST_SNAPSHOT: 'persist-snapshot',
    SETTLE_HAND: 'settle-hand',
    RECONCILIATION: 'reconciliation',
} as const

export interface ActionTimeoutJobData {
    tableId: string
    handId?: string
    seat: number
    playerId: string
}

export interface HandTransitionJobData {
    tableId: string
}

export interface HandWinnerInfo {
    seat: number
    amount: number
    hand?: string | null
    handRank?: string | null
}

export interface HandHistoryJobData {
    tableId: string
    handId: string
    handNumber: number
    rakeAmount: number
    currency: 'PLAY' | 'USD'
    winners: HandWinnerInfo[]
    board?: any[]
    pots?: any[]
    players?: any[]
    actions?: any[]
    summary?: Record<string, any>
}

export interface PersistSnapshotJobData {
    tableId: string
    snapshot: Record<string, any>
}

export interface SettleHandJobData {
    tableId: string
    handId: string
    currency?: 'PLAY' | 'USD'
    playerNetChanges: Record<string, string | number | bigint>
    rakeTotal: string | number | bigint
}

export interface ReconciliationJobData {
    batchSize?: number
    windowHours?: number
}

const queueConfig: QueueOptions = {
    connection: redisConnectionOptions,
    defaultJobOptions: {
        removeOnComplete: 100,
        removeOnFail: 200,
    },
}

let actionTimeoutQueue: Queue<ActionTimeoutJobData> | null = null
let handTransitionQueue: Queue<HandTransitionJobData> | null = null
let handHistoryQueue: Queue<HandHistoryJobData> | null = null
let persistSnapshotQueue: Queue<PersistSnapshotJobData> | null = null
let settleHandQueue: Queue<SettleHandJobData> | null = null
let reconciliationQueue: Queue<ReconciliationJobData> | null = null

export function getActionTimeoutQueue(): Queue<ActionTimeoutJobData> {
    if (!actionTimeoutQueue) {
        actionTimeoutQueue = new Queue<ActionTimeoutJobData>(QUEUE_NAMES.ACTION_TIMEOUT, queueConfig)
    }
    return actionTimeoutQueue
}

export function getHandTransitionQueue(): Queue<HandTransitionJobData> {
    if (!handTransitionQueue) {
        handTransitionQueue = new Queue<HandTransitionJobData>(QUEUE_NAMES.HAND_TRANSITION, queueConfig)
    }
    return handTransitionQueue
}

export function getHandHistoryQueue(): Queue<HandHistoryJobData> {
    if (!handHistoryQueue) {
        handHistoryQueue = new Queue<HandHistoryJobData>(QUEUE_NAMES.HAND_HISTORY, queueConfig)
    }
    return handHistoryQueue
}

export function getPersistSnapshotQueue(): Queue<PersistSnapshotJobData> {
    if (!persistSnapshotQueue) {
        persistSnapshotQueue = new Queue<PersistSnapshotJobData>(QUEUE_NAMES.PERSIST_SNAPSHOT, queueConfig)
    }
    return persistSnapshotQueue
}

export function getSettleHandQueue(): Queue<SettleHandJobData> {
    if (!settleHandQueue) {
        settleHandQueue = new Queue<SettleHandJobData>(QUEUE_NAMES.SETTLE_HAND, queueConfig)
    }
    return settleHandQueue
}

export function getReconciliationQueue(): Queue<ReconciliationJobData> {
    if (!reconciliationQueue) {
        reconciliationQueue = new Queue<ReconciliationJobData>(QUEUE_NAMES.RECONCILIATION, queueConfig)
    }
    return reconciliationQueue
}

export async function scheduleActionTimeout(
    data: ActionTimeoutJobData,
    delayMs: number,
): Promise<string> {
    const queue = getActionTimeoutQueue()
    const jobId = `timeout:${data.tableId}:${data.playerId}`

    // Remove any existing pending timeout for this player on this table
    try {
        const existingJob = await queue.getJob(jobId)
        if (existingJob) {
            await existingJob.remove()
        }
    } catch {
        // Ignore if job doesn't exist
    }

    const job = await queue.add('action-timeout', data, {
        jobId,
        delay: delayMs,
    })

    logger.debug({ jobId: job.id, tableId: data.tableId, seat: data.seat, delayMs }, 'Scheduled action timeout')
    return job.id ?? jobId
}

export async function cancelActionTimeout(tableId: string, playerId: string): Promise<void> {
    const queue = getActionTimeoutQueue()
    const jobId = `timeout:${tableId}:${playerId}`

    try {
        const job = await queue.getJob(jobId)
        if (job) {
            await job.remove()
            logger.debug({ jobId, tableId, playerId }, 'Cancelled action timeout')
        }
    } catch (err) {
        logger.warn({ err, jobId }, 'Failed to cancel action timeout job')
    }
}

export async function scheduleHandTransition(
    data: HandTransitionJobData,
    delayMs: number = 4000,
): Promise<string> {
    const queue = getHandTransitionQueue()
    const jobId = `transition:${data.tableId}`

    try {
        const existingJob = await queue.getJob(jobId)
        if (existingJob) {
            await existingJob.remove()
        }
    } catch {
        // Ignore if doesn't exist
    }

    const job = await queue.add('hand-transition', data, {
        jobId,
        delay: delayMs,
    })

    logger.debug({ jobId: job.id, tableId: data.tableId, delayMs }, 'Scheduled hand transition')
    return job.id ?? jobId
}

export async function cancelHandTransition(tableId: string): Promise<void> {
    const queue = getHandTransitionQueue()
    const jobId = `transition:${tableId}`

    try {
        const job = await queue.getJob(jobId)
        if (job) {
            await job.remove()
        }
    } catch {
        // Ignore
    }
}

export async function scheduleHandHistory(data: HandHistoryJobData): Promise<string> {
    const queue = getHandHistoryQueue()
    const job = await queue.add('save-hand-history', data, {
        attempts: 3,
        backoff: {
            type: 'exponential',
            delay: 1000,
        },
    })

    logger.debug({ jobId: job.id, tableId: data.tableId, handNumber: data.handNumber }, 'Scheduled hand history save')
    return job.id ?? ''
}

export async function schedulePersistSnapshot(data: PersistSnapshotJobData): Promise<string> {
    const queue = getPersistSnapshotQueue()
    const jobId = `snapshot:${data.tableId}`

    const job = await queue.add('persist-snapshot', data, {
        jobId,
        attempts: 3,
        backoff: {
            type: 'exponential',
            delay: 1000,
        },
        removeOnComplete: true,
    })

    logger.debug({ jobId: job.id, tableId: data.tableId }, 'Scheduled snapshot persistence')
    return job.id ?? jobId
}

export async function scheduleSettleHand(data: SettleHandJobData): Promise<string> {
    const queue = getSettleHandQueue()
    const jobId = `settle:${data.handId}`

    const job = await queue.add('settle-hand', data, {
        jobId,
        attempts: 5,
        backoff: {
            type: 'exponential',
            delay: 1000,
        },
    })

    logger.debug({ jobId: job.id, tableId: data.tableId, handId: data.handId }, 'Scheduled hand settlement')
    return job.id ?? jobId
}

export async function scheduleReconciliation(
    data: ReconciliationJobData = {},
    repeatPattern?: string,
): Promise<string> {
    const queue = getReconciliationQueue()

    const job = await queue.add('reconciliation', data, {
        repeat: repeatPattern ? { pattern: repeatPattern } : undefined,
        removeOnComplete: 10,
    })

    logger.debug({ jobId: job.id, repeatPattern }, 'Scheduled reconciliation task')
    return job.id ?? ''
}

export async function closeQueues(): Promise<void> {
    if (actionTimeoutQueue) {
        await actionTimeoutQueue.close()
        actionTimeoutQueue = null
    }
    if (handTransitionQueue) {
        await handTransitionQueue.close()
        handTransitionQueue = null
    }
    if (handHistoryQueue) {
        await handHistoryQueue.close()
        handHistoryQueue = null
    }
    if (persistSnapshotQueue) {
        await persistSnapshotQueue.close()
        persistSnapshotQueue = null
    }
    if (settleHandQueue) {
        await settleHandQueue.close()
        settleHandQueue = null
    }
    if (reconciliationQueue) {
        await reconciliationQueue.close()
        reconciliationQueue = null
    }
}
