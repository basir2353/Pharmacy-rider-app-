import type { PharmacyOption } from '../types';

type StorePayload = { stores?: PharmacyOption[] | null };

/**
 * Load pharmacies a rider can prefer during registration.
 * Live Railway builds can lag local API deploys, so fall back to the older
 * `/auth/rider/stores` list when apply-stores is missing, empty, or errors.
 */
export async function loadRiderApplyStoresWithFallback(
  fetchStores: (path: string) => Promise<StorePayload>,
): Promise<PharmacyOption[]> {
  try {
    const primary = await fetchStores('/auth/rider/apply-stores');
    const stores = primary.stores || [];
    if (stores.length) return stores;
  } catch {
    // Older production APIs return 404 for apply-stores.
  }

  const fallback = await fetchStores('/auth/rider/stores');
  return fallback.stores || [];
}
