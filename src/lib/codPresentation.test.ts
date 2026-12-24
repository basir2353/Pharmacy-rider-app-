import assert from 'node:assert/strict';
import test from 'node:test';
import { codBusinessDate, matchesSettlementScope } from './codPresentation';

test('COD business dates use Karachi midnight', () => {
  assert.equal(codBusinessDate('2026-12-21T18:59:59Z'), '2026-12-21');
  assert.equal(codBusinessDate('2026-12-21T19:00:00Z'), '2026-12-22');
  assert.equal(codBusinessDate('invalid'), '');
});

test('settlement previews must match the selected pharmacy and business day', () => {
  const preview = { storeId: 'a', settlementDate: '2026-12-22' };
  assert.equal(matchesSettlementScope(preview, 'a', '2026-12-22'), true);
  assert.equal(matchesSettlementScope(preview, 'b', '2026-12-22'), false);
  assert.equal(matchesSettlementScope(preview, 'a', '2026-12-23'), false);
  assert.equal(matchesSettlementScope(null, 'a', '2026-12-22'), false);
});
