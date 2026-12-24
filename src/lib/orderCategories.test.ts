import assert from 'node:assert/strict';
import test from 'node:test';
import { matchesOrderCategory } from './orderCategories';

test('pickup and delivery categories keep parcel stages separate', () => {
  assert.equal(matchesOrderCategory('placed', 'assigned'), true);
  assert.equal(matchesOrderCategory('preparing', 'pickup'), true);
  assert.equal(matchesOrderCategory('ready_for_pickup', 'pickup'), true);
  assert.equal(matchesOrderCategory('out_for_delivery', 'delivery'), true);
  assert.equal(matchesOrderCategory('collected', 'pickup'), false);
  assert.equal(matchesOrderCategory('delivered', 'all'), false);
  assert.equal(matchesOrderCategory('delivered', 'completed'), true);
});

test('failed and returned orders appear in issues', () => {
  for (const status of ['delivery_failed', 'returned_to_pharmacy', 'cancelled']) {
    assert.equal(matchesOrderCategory(status, 'issues'), true);
    assert.equal(matchesOrderCategory(status, 'all'), false);
  }
});
