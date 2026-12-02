import { hasPermission } from '@/lib/commerce/rbac'
import { checkDashboardPermission } from '@/lib/dashboard-auth'
import { PermissionDenied } from '@/components/dashboard/ui/permission-denied'
import { ProductsClient } from '@/components/dashboard/products/products-client'

export const dynamic = 'force-dynamic'

export default async function DashboardProductsPage() {
  const { user, allowed } = await checkDashboardPermission('products:read', '/dashboard/products')
  if (!allowed) {
    return (
      <PermissionDenied
        role={user.role}
        requiredPermission="products:read"
        moduleName="Products & Catalog"
      />
    )
  }

  return <ProductsClient canWrite={hasPermission(user.role, 'products:write')} />
}
