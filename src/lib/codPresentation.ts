export function codBusinessDate(value: string | Date): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const part = (name: string) => parts.find((p) => p.type === name)?.value || '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function matchesSettlementScope(
  preview: { storeId: string; settlementDate: string } | null,
  storeId: string,
  businessDate: string,
): boolean {
  return Boolean(storeId && businessDate && preview?.storeId === storeId && preview.settlementDate === businessDate);
}
