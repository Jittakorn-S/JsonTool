import JsonWorker from '../../workers/json.worker?worker&inline';
import { runJsonOperation } from '../json/operations';
import { JsonWorkerClient } from './client';

export function createJsonWorkerClient(): JsonWorkerClient {
    return new JsonWorkerClient(() => new JsonWorker(), async (operation, payload) => {
        return runJsonOperation(operation, payload);
    }, { maxFallbackChars: 100_000, timeoutMs: 30_000 });
}