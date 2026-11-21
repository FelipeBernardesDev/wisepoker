declare module 'redlock' {
    import { EventEmitter } from 'events'
    import type { Redis as IORedisClient, Cluster as IORedisCluster } from 'ioredis'

    type Client = IORedisClient | IORedisCluster

    export interface Settings {
        readonly driftFactor: number
        readonly retryCount: number
        readonly retryDelay: number
        readonly retryJitter: number
        readonly automaticExtensionThreshold: number
    }

    export class ResourceLockedError extends Error {
        constructor(message: string)
    }

    export class ExecutionError extends Error {
        constructor(message: string, attempts: ReadonlyArray<Promise<any>>)
    }

    export class Lock {
        readonly redlock: Redlock
        readonly resources: string[]
        readonly value: string
        expiration: number
        release(): Promise<any>
        extend(duration: number): Promise<Lock>
    }

    export default class Redlock extends EventEmitter {
        constructor(clients: Iterable<Client>, settings?: Partial<Settings>)
        acquire(resources: string[], duration: number, settings?: Partial<Settings>): Promise<Lock>
        release(lock: Lock, settings?: Partial<Settings>): Promise<any>
        extend(lock: Lock, duration: number, settings?: Partial<Settings>): Promise<Lock>
        quit(): Promise<void>
    }
}
