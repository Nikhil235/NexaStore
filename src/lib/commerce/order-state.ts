export type OrderStatus =
  | 'pending_payment'
  | 'payment_failed'
  | 'confirmed'
  | 'processing'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'return_requested'
  | 'refunded'

export type PaymentStatus =
  | 'pending'
  | 'authorized'
  | 'paid'
  | 'cod_pending'
  | 'cod_collected'
  | 'failed'
  | 'partially_refunded'
  | 'refunded'

export const ALLOWED_ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending_payment: ['payment_failed', 'confirmed', 'cancelled'],
  payment_failed: ['pending_payment', 'confirmed', 'cancelled'],
  confirmed: ['processing', 'shipped', 'cancelled', 'return_requested', 'refunded'],
  processing: ['shipped', 'cancelled', 'return_requested', 'refunded'],
  shipped: ['delivered', 'return_requested', 'refunded'],
  delivered: ['return_requested', 'refunded'],
  return_requested: ['refunded', 'delivered', 'confirmed'],
  cancelled: [],
  refunded: [],
}

export function canTransitionOrderStatus(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return true
  const allowed = ALLOWED_ORDER_TRANSITIONS[from]
  if (!allowed) return false
  return allowed.includes(to)
}

export function assertOrderStatusTransition(from: OrderStatus, to: OrderStatus): void {
  if (!canTransitionOrderStatus(from, to)) {
    throw new Error(`Invalid order status transition from "${from}" to "${to}"`)
  }
}
