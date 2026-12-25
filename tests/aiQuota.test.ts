import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockDoc = vi.fn((...segments: unknown[]) => ({ path: segments.slice(1).join('/') }));
const mockGetDoc = vi.fn();
const mockRunTransaction = vi.fn();
const mockServerTimestamp = vi.fn(() => 'SERVER_TS');

vi.mock('firebase/firestore/lite', () => ({
  doc: (...args: unknown[]) => mockDoc(...args),
  getDoc: (...args: unknown[]) => mockGetDoc(...args),
  runTransaction: (...args: unknown[]) => mockRunTransaction(...args),
  serverTimestamp: () => mockServerTimestamp(),
}));

vi.mock('../src/lib/firestore', () => ({
  fs: { __mock: true },
}));

import { AI_DAILY_LIMIT, consumeAiQuota } from '../src/lib/aiQuota';

describe('consumeAiQuota', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-25T15:00:00Z'));
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reserva atómicamente de 0 a 1 cuando no hay uso previo hoy', async () => {
    const txSet = vi.fn();
    const txGet = vi.fn(async () => ({ exists: () => false, data: () => undefined }));
    mockRunTransaction.mockImplementationOnce(async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
      cb({ get: txGet, set: txSet }),
    );

    const res = await consumeAiQuota('uid-1');

    expect(res).toEqual({
      allowed: true,
      quota: { used: 1, limit: AI_DAILY_LIMIT, remaining: 2, dayUtc: '2026-11-25' },
    });
    expect(txSet).toHaveBeenCalledTimes(1);
    expect(txSet).toHaveBeenCalledWith(
      { path: 'users/uid-1/usage/ai' },
      { count: 1, updatedAt: 'SERVER_TS' },
    );
  });

  it('reserva atómicamente de 2 a 3 dejando remaining en 0', async () => {
    const txSet = vi.fn();
    const txGet = vi.fn(async () => ({
      exists: () => true,
      data: () => ({ count: 2, updatedAt: new Date('2026-11-25T08:00:00Z') }),
    }));
    mockRunTransaction.mockImplementationOnce(async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
      cb({ get: txGet, set: txSet }),
    );

    const res = await consumeAiQuota('uid-1');

    expect(res).toEqual({
      allowed: true,
      quota: { used: 3, limit: AI_DAILY_LIMIT, remaining: 0, dayUtc: '2026-11-25' },
    });
    expect(txSet).toHaveBeenCalledWith(
      { path: 'users/uid-1/usage/ai' },
      { count: 3, updatedAt: 'SERVER_TS' },
    );
  });

  it('deniega sin llamar a tx.set cuando remaining <= 0', async () => {
    const txSet = vi.fn();
    const txGet = vi.fn(async () => ({
      exists: () => true,
      data: () => ({ count: 3, updatedAt: new Date('2026-11-25T09:00:00Z') }),
    }));
    mockRunTransaction.mockImplementationOnce(async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
      cb({ get: txGet, set: txSet }),
    );

    const res = await consumeAiQuota('uid-1');

    expect(res).toEqual({
      allowed: false,
      quota: { used: 3, limit: AI_DAILY_LIMIT, remaining: 0, dayUtc: '2026-11-25' },
    });
    expect(txSet).not.toHaveBeenCalled();
  });

  it('se recupera ante permission-denied si fetchAiQuota confirma remaining === 0', async () => {
    const permErr = Object.assign(new Error('Missing or insufficient permissions'), { code: 'permission-denied' });
    mockRunTransaction.mockRejectedValueOnce(permErr);
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({ count: 3, updatedAt: new Date('2026-11-25T10:00:00Z') }),
    });

    const res = await consumeAiQuota('uid-1');

    expect(mockGetDoc).toHaveBeenCalledTimes(1);
    expect(res).toEqual({
      allowed: false,
      quota: { used: 3, limit: AI_DAILY_LIMIT, remaining: 0, dayUtc: '2026-11-25' },
    });
  });

  it('propaga permission-denied si fetchAiQuota devuelve remaining > 0', async () => {
    const permErr = new Error('permission-denied: blocked');
    mockRunTransaction.mockRejectedValueOnce(permErr);
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({ count: 1, updatedAt: new Date('2026-11-25T10:00:00Z') }),
    });

    await expect(consumeAiQuota('uid-1')).rejects.toThrow('permission-denied: blocked');
    expect(mockGetDoc).toHaveBeenCalledTimes(1);
  });
});
