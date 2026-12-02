import { redirect } from 'next/navigation'
import { appAuth } from '@/lib/app-auth'
import { AccountNav } from '@/components/storefront/account-nav'

export const dynamic = 'force-dynamic'

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const user = await appAuth.getCurrentUser()
  if (!user) {
    redirect('/login?redirect=/account')
  }

  return (
    <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="lg:col-span-3">
          <AccountNav role={user.role} name={user.name} email={user.email} />
        </div>
        <div className="lg:col-span-9">{children}</div>
      </div>
    </section>
  )
}
