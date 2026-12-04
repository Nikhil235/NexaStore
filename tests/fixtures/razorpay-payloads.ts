import crypto from 'crypto'

export const QA_RAZORPAY_TEST_KEYS = {
  keyId: 'rzp_test_nexastore_qa',
  keySecret: 'rzp_test_secret_nexastore_qa',
  webhookSecret: 'whsec_test_nexastore_qa',
}

export function signRazorpayPayment(params: {
  razorpayOrderId: string
  razorpayPaymentId: string
  secret?: string
}): string {
  const secret = params.secret ?? QA_RAZORPAY_TEST_KEYS.keySecret
  return crypto
    .createHmac('sha256', secret)
    .update(`${params.razorpayOrderId}|${params.razorpayPaymentId}`)
    .digest('hex')
}

export function signRazorpayWebhookBody(
  rawBody: string,
  secret = QA_RAZORPAY_TEST_KEYS.webhookSecret,
): string {
  return crypto.createHmac('sha256', secret).update(rawBody).digest('hex')
}

export function buildRazorpayWebhookEvent(params: {
  eventId: string
  event: 'payment.captured' | 'payment.failed' | 'order.paid' | 'refund.processed'
  orderId?: string
  orderNumber?: string
  razorpayOrderId: string
  razorpayPaymentId: string
  amountPaise: number
  refundId?: string
  refundAmountPaise?: number
  errorDescription?: string
  vpa?: string
  method?: string
}) {
  if (params.event === 'refund.processed') {
    return {
      id: params.eventId,
      entity: 'event',
      event: 'refund.processed',
      payload: {
        refund: {
          entity: {
            id: params.refundId ?? `rfnd_test_${params.eventId}`,
            payment_id: params.razorpayPaymentId,
            amount: params.refundAmountPaise ?? params.amountPaise,
            currency: 'INR',
            notes: {
              ...(params.orderId ? { orderId: params.orderId } : {}),
              ...(params.orderNumber ? { orderNumber: params.orderNumber } : {}),
            },
          },
        },
        payment: {
          entity: {
            id: params.razorpayPaymentId,
            order_id: params.razorpayOrderId,
            amount: params.amountPaise,
            currency: 'INR',
            notes: {
              ...(params.orderId ? { orderId: params.orderId } : {}),
              ...(params.orderNumber ? { orderNumber: params.orderNumber } : {}),
            },
          },
        },
      },
    }
  }

  return {
    id: params.eventId,
    entity: 'event',
    event: params.event,
    payload: {
      payment: {
        entity: {
          id: params.razorpayPaymentId,
          order_id: params.razorpayOrderId,
          amount: params.amountPaise,
          currency: 'INR',
          method: params.method ?? 'upi',
          vpa: params.vpa ?? 'success@razorpay',
          error_description: params.errorDescription,
          notes: {
            ...(params.orderId ? { orderId: params.orderId } : {}),
            ...(params.orderNumber ? { orderNumber: params.orderNumber } : {}),
          },
        },
      },
      ...(params.event === 'order.paid'
        ? {
            order: {
              entity: {
                id: params.razorpayOrderId,
                amount: params.amountPaise,
                currency: 'INR',
                status: 'paid',
                notes: {
                  ...(params.orderId ? { orderId: params.orderId } : {}),
                  ...(params.orderNumber ? { orderNumber: params.orderNumber } : {}),
                },
              },
            },
          }
        : {}),
    },
  }
}
