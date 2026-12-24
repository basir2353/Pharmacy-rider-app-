import type { RiderOrder } from '../types';

export type PickupVerifyMatch =
  | {
      ok: true;
      matched: 'order_number' | 'package_id' | 'sku' | 'barcode' | 'product_id';
      reason: string;
    }
  | { ok: false; reason: string };

export function expectedPackageCode(order: RiderOrder | null | undefined): string {
  const custom = order?.pickupVerification?.packageCode?.trim();
  if (custom) return custom;
  return order?.number ? `PKG-${order.number}` : '';
}

export function validatePickupQuantities(
  items: NonNullable<RiderOrder['items']>,
  counts: Record<string, number>,
): { ok: true } | { ok: false; reason: string } {
  if (!items.length) return { ok: false, reason: 'Order items are unavailable.' };
  const missing: string[] = [];
  const extra: string[] = [];
  for (const item of items) {
    const key = item.sku || item.productId || item.name;
    const actual = counts[key] ?? 0;
    if (actual < item.quantity) {
      missing.push(`${item.name} (${actual}/${item.quantity})`);
    } else if (actual > item.quantity) {
      extra.push(`${item.name} (${actual}/${item.quantity})`);
    }
  }
  if (missing.length || extra.length) {
    const parts = [];
    if (missing.length) parts.push(`Missing/short: ${missing.join(', ')}`);
    if (extra.length) parts.push(`Extra: ${extra.join(', ')}`);
    return { ok: false, reason: parts.join(' · ') };
  }
  return { ok: true };
}

function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase();
}

/**
 * Client-side gate: scanned/entered code must belong to THIS assigned order.
 * Does not authorize pickup by itself — backend must still enforce assignment.
 */
export function verifyPickupCodeAgainstOrder(
  code: string,
  order: RiderOrder | null | undefined,
): PickupVerifyMatch {
  const normalized = normalizeCode(code);
  if (!normalized) {
    return { ok: false, reason: 'Enter or scan the order number or medicine SKU barcode.' };
  }
  if (!order?.number) {
    return { ok: false, reason: 'Order details are not loaded yet.' };
  }

  const matches = new Map<string, Extract<PickupVerifyMatch, { ok: true }>>();
  const pkgCode = expectedPackageCode(order);
  if (normalized === normalizeCode(pkgCode)) matches.set('package', { ok: true, matched: 'package_id', reason: `Matched package ID ${pkgCode}.` });
  if (normalized === normalizeCode(order.number)) matches.set('order', { ok: true, matched: 'order_number', reason: `Matched assigned order ${order.number}.` });
  for (const item of order.items || []) {
    const key = `product:${item.productId || normalizeCode(item.sku || '')}`;
    const sku = normalizeCode(item.sku || '');
    if (sku && normalized === sku) {
      matches.set(key, {
        ok: true,
        matched: 'sku',
        reason: `Matched line item SKU ${item.sku} on this order.`,
      });
    }
    const barcode = normalizeCode(item.barcode || '');
    if (barcode && normalized === barcode && !matches.has(key)) {
      matches.set(key, {
        ok: true,
        matched: 'barcode',
        reason: `Matched medicine barcode on this order.`,
      });
    }
    const productId = normalizeCode(item.productId || '');
    if (productId && normalized === productId && !matches.has(key)) {
      matches.set(key, {
        ok: true,
        matched: 'product_id',
        reason: 'Matched a product on this assigned order.',
      });
    }
  }
  if (matches.size > 1) return { ok: false, reason: 'Code matches more than one identifier. Scan the package ID.' };
  if (matches.size === 1) return [...matches.values()][0];

  return {
    ok: false,
    reason: 'Code does not match this assigned order number or its medicine barcodes/SKUs.',
  };
}
