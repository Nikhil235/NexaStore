import { describe, expect, it } from 'vitest'
import {
  assertOrderStatusTransition,
  canTransitionOrderStatus,
} from '../order-state'

describe('Order status transitions', () => {
  it('allows valid forward lifecycle transitions', () => {
    expect(canTransitionOrderStatus('pending_payment', 'payment_failed')).toBe(true)
    expect(canTransitionOrderStatus('payment_failed', 'pending_payment')).toBe(true)
    expect(canTransitionOrderStatus('payment_failed', 'confirmed')).toBe(true)
    expect(canTransitionOrderStatus('payment_failed', 'cancelled')).toBe(true)
    expect(canTransitionOrderStatus('pending_payment', 'confirmed')).toBe(true)
    expect(canTransitionOrderStatus('pending_payment', 'cancelled')).toBe(true)
    expect(canTransitionOrderStatus('confirmed', 'processing')).toBe(true)
    expect(canTransitionOrderStatus('processing', 'shipped')).toBe(true)
    expect(canTransitionOrderStatus('shipped', 'delivered')).toBe(true)
    expect(canTransitionOrderStatus('delivered', 'return_requested')).toBe(true)
    expect(canTransitionOrderStatus('return_requested', 'refunded')).toBe(true)
  })

  it('allows idempotent same-status transitions', () => {
    expect(canTransitionOrderStatus('confirmed', 'confirmed')).toBe(true)
    expect(canTransitionOrderStatus('refunded', 'refunded')).toBe(true)
  })

  it('blocks illegal transitions and terminal state reversals', () => {
    expect(canTransitionOrderStatus('pending_payment', 'delivered')).toBe(false)
    expect(canTransitionOrderStatus('cancelled', 'confirmed')).toBe(false)
    expect(canTransitionOrderStatus('refunded', 'confirmed')).toBe(false)
    expect(() => assertOrderStatusTransition('cancelled', 'confirmed')).toThrow(
      /Invalid order status transition/,
    )
  })
})
