import { reconcileMissedRazorpayWebhook } from '../../src/lib/commerce/payments'

async function main() {
  const orderId = process.argv[2]
  const razorpayOrderId = process.argv[3]
  if (!orderId || !razorpayOrderId) {
    throw new Error('Usage: run-reconcile.ts <orderId> <razorpayOrderId>')
  }
  const result = await reconcileMissedRazorpayWebhook({ orderId, razorpayOrderId })
  console.log(`QA_RECONCILE_RESULT:${JSON.stringify(result)}`)
  process.exit(0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
