import { redirect } from 'next/navigation'
import { appAuth } from '@/lib/app-auth'

export default async function OrderSmartRedirectPage({
  params,
}: {
  params: Promise<{ orderNumber: string }>
}) {
  const { orderNumber } = await params
  const user = await appAuth.getCurrentUser()
  const encoded = encodeURIComponent(orderNumber)

  if (user) {
    redirect(`/account/orders/${encoded}`)
  }
  redirect(`/orders/track?orderNumber=${encoded}`)
}
