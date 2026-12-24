import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeRiderActivity } from './activityFeed';

test('activity combines actual timestamps and ignores invalid dates', () => {
  const rows = mergeRiderActivity({
    deliveries: [{ orderNumber: 'A', status: 'delivered', updatedAt: '2026-12-22T10:00:00Z' }],
    shifts: [{ id: 's', status: 'completed', startedAt: '2026-12-22T08:00:00Z', endedAt: '2026-12-22T11:00:00Z' }],
    cash: [{ id: 'c', reference: 'C', status: 'submitted', createdAt: 'invalid' }],
    notifications: [{ id: 'n', title: 'Update', body: 'Details', createdAt: '2026-12-22T09:00:00Z' }],
  });
  assert.deepEqual(rows.map((row) => row.kind), ['shift', 'delivery', 'notification']);
});
