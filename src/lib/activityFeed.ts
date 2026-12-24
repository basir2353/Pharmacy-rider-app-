export type ActivityEntry = {
  key: string;
  kind: 'delivery' | 'shift' | 'cash' | 'notification';
  title: string;
  detail: string;
  at: string;
};

export function mergeRiderActivity(input: {
  deliveries: Array<{ orderNumber: string; status: string; updatedAt: string }>;
  shifts: Array<{ id: string; status: string; startedAt: string; endedAt: string | null }>;
  cash: Array<{ id: string; reference: string; status: string; createdAt: string }>;
  notifications: Array<{ id: string; title: string; body: string; createdAt: string }>;
}): ActivityEntry[] {
  const entries: ActivityEntry[] = [
    ...input.deliveries.map((row): ActivityEntry => ({
      key: `delivery:${row.orderNumber}`, kind: 'delivery', title: row.orderNumber, detail: row.status, at: row.updatedAt,
    })),
    ...input.shifts.map((row): ActivityEntry => ({
      key: `shift:${row.id}`, kind: 'shift', title: 'Duty shift', detail: row.status, at: row.endedAt || row.startedAt,
    })),
    ...input.cash.map((row): ActivityEntry => ({
      key: `cash:${row.id}`, kind: 'cash', title: row.reference, detail: row.status, at: row.createdAt,
    })),
    ...input.notifications.map((row): ActivityEntry => ({
      key: `notification:${row.id}`, kind: 'notification', title: row.title, detail: row.body, at: row.createdAt,
    })),
  ];
  return entries.filter((entry) => Number.isFinite(Date.parse(entry.at)))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.key.localeCompare(b.key))
    .slice(0, 8);
}
