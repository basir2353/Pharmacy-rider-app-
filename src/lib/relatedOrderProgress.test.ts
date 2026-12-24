import test from 'node:test';
import assert from 'node:assert/strict';
import { relatedOrderProgress } from './relatedOrderProgress';

test('tracks each checkout independently and ignores standalone orders', () => {
  const groups = relatedOrderProgress([
    { checkoutGroupId: 'a', status: 'delivered' },
    { checkoutGroupId: 'a', status: 'preparing' },
    { checkoutGroupId: 'b', status: 'delivery_failed' },
    { status: 'delivered' },
  ]);
  assert.deepEqual(groups.get('a'), { total: 2, delivered: 1 });
  assert.deepEqual(groups.get('b'), { total: 1, delivered: 0 });
  assert.equal(groups.size, 2);
});
