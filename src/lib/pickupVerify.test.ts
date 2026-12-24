import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  expectedPackageCode,
  validatePickupQuantities,
  verifyPickupCodeAgainstOrder,
} from './pickupVerify';
import type { RiderOrder } from '../types';

const sample: RiderOrder = {
  id: '1',
  number: 'ORD-1001',
  status: 'preparing',
  deliveryType: 'delivery',
  paymentLabel: 'COD',
  total: 500,
  items: [
    {
      productId: 'p1',
      name: 'Panadol',
      sku: 'SKU-7788',
      barcode: '6281001234567',
      unitPrice: 100,
      quantity: 2,
      lineTotal: 200,
    },
  ],
};

describe('verifyPickupCodeAgainstOrder', () => {
  it('matches order number', () => {
    const result = verifyPickupCodeAgainstOrder('ord-1001', sample);
    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.matched, 'order_number');
  });

  it('matches item sku', () => {
    const result = verifyPickupCodeAgainstOrder('SKU-7788', sample);
    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.matched, 'sku');
  });

  it('matches product barcode', () => {
    const result = verifyPickupCodeAgainstOrder('6281001234567', sample);
    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.matched, 'barcode');
  });

  it('rejects unrelated codes', () => {
    const result = verifyPickupCodeAgainstOrder('OTHER-999', sample);
    assert.equal(result.ok, false);
  });

  it('rejects partial identifiers and missing quantities', () => {
    for (const code of ['1001', 'ORD-100', 'SKU-778', 'SKU7788', 'PKG-ORD-1001-extra']) {
      assert.equal(verifyPickupCodeAgainstOrder(code, sample).ok, false);
    }
    assert.equal(validatePickupQuantities(sample.items!, {}).ok, false);
  });

  it('rejects a barcode shared by different products', () => {
    const order = { ...sample, items: [...sample.items!, { ...sample.items![0], productId: 'p2', sku: 'SKU-2' }] };
    assert.equal(verifyPickupCodeAgainstOrder('6281001234567', order).ok, false);
  });

  it('matches package ID and validates item quantities', () => {
    assert.equal(expectedPackageCode(sample), 'PKG-ORD-1001');
    const pkgMatch = verifyPickupCodeAgainstOrder('PKG-ORD-1001', sample);
    assert.equal(pkgMatch.ok, true);
    if (pkgMatch.ok) assert.equal(pkgMatch.matched, 'package_id');

    assert.equal(validatePickupQuantities(sample.items!, { 'SKU-7788': 2 }).ok, true);
    assert.equal(validatePickupQuantities(sample.items!, { 'SKU-7788': 1 }).ok, false);
    assert.equal(validatePickupQuantities(sample.items!, { 'SKU-7788': 3 }).ok, false);
  });
});
