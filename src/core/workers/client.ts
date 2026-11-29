export interface WorkerLike {
    addEventListener(type: 'message' | 'error', listener: (event: MessageEvent | ErrorEvent) => void): void;
    removeEventListener(type: 'message' | 'error', listener: (event: MessageEvent | ErrorEvent) => void): void;
    postMessage(message: unknown): void;
    terminate(): void;
}

export type WorkerFallback = (operation: string, payload: unknown) => Promise<unknown>;

interface WorkerResponse {
    id: number;
    ok: boolean;
    result?: unknown;
    error?: string;
}

interface PendingRequest {
    resolve(value: unknown): void;
    reject(error: Error): void;
    signal?: AbortSignal;
    abort?: () => void;
    timeout?: ReturnType<typeof setTimeout>;
}

interface ClientOptions {
    maxFallbackChars?: number;
    maxPendingRequests?: number;
    timeoutMs?: number;
}

function abortError(): Error {
    return new DOMException('The operation was aborted', 'AbortError');
}

function requestSize(payload: unknown, maxChars: number): number {
    let stringChars = 0;
    try {
        return JSON.stringify(payload, (key, value: unknown) => {
            stringChars += key.length + (typeof value === 'string' ? value.length : 0);
            if (stringChars > maxChars) throw new Error('Fallback payload is too large');
            return value;
        })?.length ?? 0;
    } catch {
        return Number.POSITIVE_INFINITY;
    }
}

export class JsonWorkerClient {
    private worker: WorkerLike | null = null;
    private nextId = 1;
    private readonly pending = new Map<number, PendingRequest>();
    private readonly onMessage = (event: MessageEvent | ErrorEvent) => {
        const response = (event as MessageEvent<WorkerResponse>).data;
        const request = this.pending.get(response?.id);
        if (!request) return;
        this.finish(response.id);
        if (response.ok) request.resolve(response.result);
        else request.reject(new Error(response.error ?? 'Worker operation failed'));
    };
    private readonly onError = (event: MessageEvent | ErrorEvent) => {
        const error = new Error('Worker failed');
        if ('message' in event && event.message) error.message = event.message;
        this.stopWorker(error);
    };

    constructor(
        private readonly createWorker: () => WorkerLike,
        private readonly fallback: WorkerFallback,
        private readonly options: ClientOptions = {},
    ) { }

    get pendingCount(): number {
        return this.pending.size;
    }

    async run<T>(operation: string, payload: unknown, signal?: AbortSignal): Promise<T> {
        if (signal?.aborted) throw abortError();
        if (this.pending.size >= (this.options.maxPendingRequests ?? 16)) {
            throw new Error('Too many worker operations are pending');
        }
        let worker: WorkerLike;
        try {
            worker = this.getWorker();
        } catch {
            const maxFallbackChars = this.options.maxFallbackChars ?? 100_000;
            if (requestSize(payload, maxFallbackChars) > maxFallbackChars) {
                throw new Error('Worker is unavailable and this input is too large for fallback processing');
            }
            return await this.runFallback<T>(operation, payload, signal);
        }

        const id = this.nextId++;
        return await new Promise<T>((resolve, reject) => {
            const request: PendingRequest = { resolve: resolve as (value: unknown) => void, reject, signal };
            request.abort = () => {
                this.stopWorker(abortError(), id);
            };
            signal?.addEventListener('abort', request.abort, { once: true });
            const timeoutMs = this.options.timeoutMs ?? 30_000;
            if (timeoutMs > 0) {
                request.timeout = setTimeout(() => {
                    this.stopWorker(new Error('Worker operation timed out'), id);
                }, timeoutMs);
            }
            this.pending.set(id, request);
            try {
                worker.postMessage({ id, operation, payload });
            } catch (error) {
                this.finish(id);
                reject(error instanceof Error ? error : new Error('Could not send request to worker'));
            }
        });
    }

    dispose(): void {
        this.stopWorker(new Error('Worker client was disposed'));
    }

    private getWorker(): WorkerLike {
        if (!this.worker) {
            this.worker = this.createWorker();
            this.worker.addEventListener('message', this.onMessage);
            this.worker.addEventListener('error', this.onError);
        }
        return this.worker;
    }

    private finish(id: number): void {
        const request = this.pending.get(id);
        if (!request) return;
        this.pending.delete(id);
        if (request.timeout) clearTimeout(request.timeout);
        if (request.abort) request.signal?.removeEventListener('abort', request.abort);
    }

    private stopWorker(reason: Error, primaryRequestId?: number): void {
        const worker = this.worker;
        if (worker) {
            worker.removeEventListener('message', this.onMessage);
            worker.removeEventListener('error', this.onError);
            worker.terminate();
            this.worker = null;
        }
        for (const [id, request] of this.pending) {
            this.finish(id);
            request.reject(primaryRequestId === undefined || id === primaryRequestId
                ? reason
                : new Error('Worker stopped before this operation completed'));
        }
    }

    private async runFallback<T>(operation: string, payload: unknown, signal?: AbortSignal): Promise<T> {
        if (!signal) return await this.fallback(operation, payload) as T;
        if (signal.aborted) throw abortError();
        return await new Promise<T>((resolve, reject) => {
            const onAbort = () => reject(abortError());
            signal.addEventListener('abort', onAbort, { once: true });
            this.fallback(operation, payload).then(
                (value) => resolve(value as T),
                reject,
            ).finally(() => signal.removeEventListener('abort', onAbort));
        });
    }
}