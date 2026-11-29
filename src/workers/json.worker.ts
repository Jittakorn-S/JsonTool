import { runJsonOperation } from '../core/json/operations';

interface JsonRequest {
    id: number;
    operation: string;
    payload: unknown;
}

const workerScope = self as unknown as {
    addEventListener(type: 'message', listener: (event: MessageEvent<JsonRequest>) => void): void;
    postMessage(message: unknown): void;
};

workerScope.addEventListener('message', (event) => {
    const { id, operation, payload } = event.data;
    try {
        workerScope.postMessage({ id, ok: true, result: runJsonOperation(operation, payload) });
    } catch (error) {
        workerScope.postMessage({
            id,
            ok: false,
            error: error instanceof Error ? error.message : 'JSON operation failed',
        });
    }
});