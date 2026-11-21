import { Worker } from 'bullmq'
import { QUEUE_NAMES, scheduleReconciliation } from '@/queues/game-queues.js'
import { redisConnectionOptions, closeRedis } from '@/lib/redis.js'
import { processActionTimeout } from './game-action-timeout.worker.js'
import { processHandTransition } from './game-hand-transition.worker.js'
import { processHandHistory } from './game-hand-history.worker.js'
import { processPersistSnapshot } from './persist-snapshot.worker.js'
import { processSettleHand } from './settle-hand.worker.js'
import { processReconciliation } from './reconciliation.worker.js'
import { logger } from '@/lib/logger.js'

export interface RunningWorkers {
    actionTimeoutWorker: Worker
    handTransitionWorker: Worker
    handHistoryWorker: Worker
    persistSnapshotWorker: Worker
    settleHandWorker: Worker
    reconciliationWorker: Worker
}

let runningWorkers: RunningWorkers | null = null

export function startWorkers(): RunningWorkers {
    if (runningWorkers) {
        return runningWorkers
    }

    const workerOptions = {
        connection: redisConnectionOptions,
        concurrency: 5,
    }

    const actionTimeoutWorker = new Worker(
        QUEUE_NAMES.ACTION_TIMEOUT,
        processActionTimeout,
        workerOptions,
    )

    const handTransitionWorker = new Worker(
        QUEUE_NAMES.HAND_TRANSITION,
        processHandTransition,
        workerOptions,
    )

    const handHistoryWorker = new Worker(
        QUEUE_NAMES.HAND_HISTORY,
        processHandHistory,
        workerOptions,
    )

    const persistSnapshotWorker = new Worker(
        QUEUE_NAMES.PERSIST_SNAPSHOT,
        processPersistSnapshot,
        workerOptions,
    )

    const settleHandWorker = new Worker(
        QUEUE_NAMES.SETTLE_HAND,
        processSettleHand,
        workerOptions,
    )

    const reconciliationWorker = new Worker(
        QUEUE_NAMES.RECONCILIATION,
        processReconciliation,
        { ...workerOptions, concurrency: 1 },
    )

    actionTimeoutWorker.on('failed', (job, err) => {
        logger.error({ jobId: job?.id, err }, 'Action timeout worker job failed')
    })

    handTransitionWorker.on('failed', (job, err) => {
        logger.error({ jobId: job?.id, err }, 'Hand transition worker job failed')
    })

    handHistoryWorker.on('failed', (job, err) => {
        logger.error({ jobId: job?.id, err }, 'Hand history worker job failed')
    })

    persistSnapshotWorker.on('failed', (job, err) => {
        logger.error({ jobId: job?.id, err }, 'Persist snapshot worker job failed')
    })

    settleHandWorker.on('failed', (job, err) => {
        logger.error({ jobId: job?.id, err }, 'Settle hand worker job failed')
    })

    reconciliationWorker.on('failed', (job, err) => {
        logger.error({ jobId: job?.id, err }, 'Reconciliation worker job failed')
    })

    runningWorkers = {
        actionTimeoutWorker,
        handTransitionWorker,
        handHistoryWorker,
        persistSnapshotWorker,
        settleHandWorker,
        reconciliationWorker,
    }

    // Schedule periodic reconciliation (runs every 6 hours by default)
    scheduleReconciliation({ windowHours: 24, batchSize: 100 }, '0 */6 * * *').catch((err) => {
        logger.warn({ err }, 'Failed to schedule repeatable reconciliation job')
    })

    logger.info('WisePoker workers started successfully (6 workers active)')
    return runningWorkers
}

export async function stopWorkers(): Promise<void> {
    if (!runningWorkers) return

    logger.info('Stopping game workers...')

    await Promise.all([
        runningWorkers.actionTimeoutWorker.close(),
        runningWorkers.handTransitionWorker.close(),
        runningWorkers.handHistoryWorker.close(),
        runningWorkers.persistSnapshotWorker.close(),
        runningWorkers.settleHandWorker.close(),
        runningWorkers.reconciliationWorker.close(),
    ])

    runningWorkers = null
    await closeRedis()

    logger.info('Game workers stopped cleanly')
}

// Enable standalone CLI execution (e.g. `pnpm worker`)
const isMainModule =
    typeof process !== 'undefined' &&
    process.argv[1] &&
    (process.argv[1].endsWith('workers/index.ts') || process.argv[1].endsWith('workers/index.js'))

if (isMainModule) {
    startWorkers()

    const shutdown = async () => {
        logger.info('Shutdown signal received, closing workers...')
        await stopWorkers()
        process.exit(0)
    }

    process.on('SIGTERM', shutdown)
    process.on('SIGINT', shutdown)
}
