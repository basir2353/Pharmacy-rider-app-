/** Progress for related orders present in the current Rider order response. */
export function relatedOrderProgress(
  orders: ReadonlyArray<{ checkoutGroupId?: string | null; status: string }>,
) {
  const groups = new Map<string, { total: number; delivered: number }>();
  for (const order of orders) {
    if (!order.checkoutGroupId) continue;
    const group = groups.get(order.checkoutGroupId) ?? { total: 0, delivered: 0 };
    group.total += 1;
    if (order.status === 'delivered') group.delivered += 1;
    groups.set(order.checkoutGroupId, group);
  }
  return groups;
}
