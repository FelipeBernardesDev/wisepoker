import { env } from './config/env.js'
import { app } from './app.js'
import { logger } from './lib/logger.js'
import { startWorkers, stopWorkers } from './workers/index.js'
import { recoverActiveTables } from './game/crash-recovery.js'

async function start() {
    try {
        await app.listen({
            port: env.PORT,
            host: env.HOST,
        })

        // Start BullMQ workers in the same process so they share TableManager memory
        startWorkers()

        // Recover active tables from the database after crash/restart
        recoverActiveTables().catch((err) => {
            logger.error({ err }, 'Crash recovery failed — active tables may need manual restart')
        })

        const shutdown = async () => {
            logger.info('Shutdown signal received, closing workers and HTTP server...')
            await stopWorkers()
            await app.close()
            process.exit(0)
        }

        process.on('SIGTERM', shutdown)
        process.on('SIGINT', shutdown)
    } catch (err) {
        logger.error(err)
        process.exit(1)
    }
}

start()
