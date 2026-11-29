import { describe, expect, test, vi } from 'vitest';
import { JsonWorkerClient, type WorkerLike } from '../../../src/core/workers/client';

class MockWorker implements WorkerLike {
  listeners = new Map<string, Set<(event: MessageEvent | ErrorEvent) => void>>();
  posted: unknown[] = [];
  terminated = false;

  addEventListener(type: 'message' | 'error', listener: (event: MessageEvent | ErrorEvent) => void) {
    const listeners = this.listeners.get(type) ?? new Set();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }

  removeEventListener(type: 'message' | 'error', listener: (event: MessageEvent | ErrorEvent) => void) {
    this.listeners.get(type)?.delete(listener);
  }

  postMessage(message: unknown) {
    this.posted.push(message);
  }

  terminate() {
    this.terminated = true;
  }

  respond(data: unknown) {
    for (const listener of this.listeners.get('message') ?? []) {
      listener({ data } as MessageEvent);
    }
  }
}

describe('JSON worker client', () => {
  test('correlates concurrent requests by their request IDs', async () => {
    const worker = new MockWorker();
    const client = new JsonWorkerClient(() => worker, async () => null);
    const first = client.run('validate', { input: '{}' });
    const second = client.run('validate', { input: '[]' });
    const [firstRequest, secondRequest] = worker.posted as Array<{ id: number }>;

    worker.respond({ id: secondRequest.id, ok: true, result: 'second' });
    worker.respond({ id: firstRequest.id, ok: true, result: 'first' });
    await expect(first).resolves.toBe('first');
    await expect(second).resolves.toBe('second');
    client.dispose();
  });

  test('ignores a response after its request is cancelled', async () => {
    const worker = new MockWorker();
    const client = new JsonWorkerClient(() => worker, async () => null);
    const controller = new AbortController();
    const request = client.run('validate', { input: '{}' }, controller.signal);
    const [{ id }] = worker.posted as Array<{ id: number }>;
    controller.abort();
    await expect(request).rejects.toMatchObject({ name: 'AbortError' });
    expect(worker.terminated).toBe(true);
    worker.respond({ id, ok: true, result: 'stale' });
    expect(client.pendingCount).toBe(0);
    client.dispose();
  });

  test('recreates the worker after cancellation so a new request is not queued behind stale work', async () => {
    const firstWorker = new MockWorker();
    const secondWorker = new MockWorker();
    const workers = [firstWorker, secondWorker];
    const client = new JsonWorkerClient(() => workers.shift() ?? new MockWorker(), async () => null);
    const controller = new AbortController();
    const cancelled = client.run('validate', { input: '{}' }, controller.signal);
    controller.abort();
    await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' });

    const current = client.run('validate', { input: '[]' });
    expect(firstWorker.terminated).toBe(true);
    expect(secondWorker.posted).toHaveLength(1);
    const [{ id }] = secondWorker.posted as Array<{ id: number }>;
    secondWorker.respond({ id, ok: true, result: 'fresh' });
    await expect(current).resolves.toBe('fresh');
    client.dispose();
  });

  test('uses fallback only for small inputs when Worker construction fails', async () => {
    const fallback = vi.fn(async () => 'fallback');
    const client = new JsonWorkerClient(() => { throw new Error('blocked'); }, fallback, {
      maxFallbackChars: 14,
    });
    await expect(client.run('validate', { input: '{}' })).resolves.toBe('fallback');
    await expect(client.run('validate', { input: '12345' })).rejects.toThrow(/worker.*unavailable/i);
    expect(fallback).toHaveBeenCalledTimes(1);
    client.dispose();
  });

  test('rejects oversized test definitions even when the JSON input is small', async () => {
    const client = new JsonWorkerClient(() => { throw new Error('blocked'); }, async () => 'fallback', {
      maxFallbackChars: 100,
    });
    await expect(client.run('assert', {
      input: '{}',
      testDefinitions: ' '.repeat(101),
    })).rejects.toThrow(/worker.*unavailable/i);
    client.dispose();
  });

  test.each([
    ['string value', { input: 'x'.repeat(101) }],
    ['property name', { ['x'.repeat(101)]: '' }],
  ])('stops scanning after an oversized %s', async (_name, oversizedField) => {
    const readRemaining = vi.fn(() => 'small');
    const fallback = vi.fn(async () => 'fallback');
    const client = new JsonWorkerClient(() => { throw new Error('blocked'); }, fallback, {
      maxFallbackChars: 100,
    });
    await expect(client.run('validate', {
      ...oversizedField,
      get remaining() { return readRemaining(); },
    })).rejects.toThrow(/worker.*unavailable/i);
    expect(readRemaining).not.toHaveBeenCalled();
    expect(fallback).not.toHaveBeenCalled();
    client.dispose();
  });
});
