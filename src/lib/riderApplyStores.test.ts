import assert from 'node:assert/strict';
import test from 'node:test';

import { loadRiderApplyStoresWithFallback } from './riderApplyStores';

const sample = [{ id: 's1', name: 'Ali Pharmacy', address: 'Karachi', city: 'Karachi' }];

test('uses apply-stores when the live API returns pharmacies', async () => {
  const calls: string[] = [];
  const stores = await loadRiderApplyStoresWithFallback(async (path) => {
    calls.push(path);
    return { stores: sample };
  });
  assert.deepEqual(stores, sample);
  assert.deepEqual(calls, ['/auth/rider/apply-stores']);
});

test('falls back to /auth/rider/stores when apply-stores is missing on production', async () => {
  const calls: string[] = [];
  const stores = await loadRiderApplyStoresWithFallback(async (path) => {
    calls.push(path);
    if (path === '/auth/rider/apply-stores') {
      const error = new Error('Request failed (404)') as Error & { status?: number };
      error.status = 404;
      throw error;
    }
    return { stores: sample };
  });
  assert.deepEqual(stores, sample);
  assert.deepEqual(calls, ['/auth/rider/apply-stores', '/auth/rider/stores']);
});

test('falls back when apply-stores returns an empty list', async () => {
  const stores = await loadRiderApplyStoresWithFallback(async (path) => {
    if (path === '/auth/rider/apply-stores') return { stores: [] };
    return { stores: sample };
  });
  assert.deepEqual(stores, sample);
});
