export type OrderCategory = 'all' | 'progress' | 'assigned' | 'pickup' | 'delivery' | 'completed' | 'issues';

export function matchesOrderCategory(status: string, category: OrderCategory): boolean {
  switch (category) {
    case 'assigned': return status === 'placed';
    case 'pickup': return ['preparing', 'ready_for_pickup'].includes(status);
    case 'delivery': return ['collected', 'out_for_delivery'].includes(status);
    case 'completed': return status === 'delivered';
    case 'issues': return ['delivery_failed', 'returned_to_pharmacy', 'cancelled'].includes(status);
    case 'progress': return ['preparing', 'ready_for_pickup', 'collected', 'out_for_delivery'].includes(status);
    case 'all': return ['placed', 'preparing', 'ready_for_pickup', 'collected', 'out_for_delivery'].includes(status);
  }
}
