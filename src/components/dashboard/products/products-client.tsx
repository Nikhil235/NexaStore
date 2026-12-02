'use client'

import Image from 'next/image'
import { useCallback, useEffect, useState } from 'react'
import { Archive, Download, Edit3, Plus, Upload, X } from 'lucide-react'
import { toast } from 'sonner'
import { formatINR } from '@/lib/commerce/pricing'
import { PageHeader } from '@/components/dashboard/ui/page-header'
import { DataTableToolbar, PaginationBar } from '@/components/dashboard/ui/data-table-toolbar'
import { StatusBadge } from '@/components/dashboard/ui/status-badge'
import { ConfirmDialog } from '@/components/dashboard/ui/confirm-dialog'
import { EmptyState, ErrorBanner } from '@/components/dashboard/ui/empty-state'
import {
  ProductEditorDrawer,
  type AdminProductRecord,
  type AdminVariantRecord,
  type CatalogRefItem,
} from './product-editor-drawer'

function relLabel(val: unknown): string {
  if (!val || typeof val !== 'object') return '—'
  const obj = val as { name?: string; title?: string }
  return obj.name || obj.title || '—'
}

export function ProductsClient({ canWrite }: { canWrite: boolean }) {
  const [products, setProducts] = useState<AdminProductRecord[]>([])
  const [variants, setVariants] = useState<AdminVariantRecord[]>([])
  const [categories, setCategories] = useState<CatalogRefItem[]>([])
  const [brands, setBrands] = useState<CatalogRefItem[]>([])
  const [collections, setCollections] = useState<CatalogRefItem[]>([])
  const [mediaList, setMediaList] = useState<CatalogRefItem[]>([])

  const [q, setQ] = useState('')
  const [status, setStatus] = useState('all')
  const [category, setCategory] = useState('all')
  const [page, setPage] = useState(1)
  const [meta, setMeta] = useState({ totalPages: 1, totalDocs: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [drawerOpen, setDrawerOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState<AdminProductRecord | null>(null)
  const [archiveTarget, setArchiveTarget] = useState<AdminProductRecord | null>(null)
  const [archiving, setArchiving] = useState(false)

  const [csvOpen, setCsvOpen] = useState(false)
  const [csvText, setCsvText] = useState('sku,price_inr,stock\n')
  const [csvImporting, setCsvImporting] = useState(false)

  const fetchProducts = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (q.trim()) params.set('q', q.trim())
      if (status !== 'all') params.set('status', status)
      if (category !== 'all') params.set('category', category)
      params.set('page', String(page))
      params.set('limit', '25')

      const res = await fetch(`/api/admin/products?${params.toString()}`, { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Failed to load catalog.')
      }
      setProducts((json.data?.products ?? []) as AdminProductRecord[])
      setVariants((json.data?.variants ?? []) as AdminVariantRecord[])
      setCategories((json.data?.categories ?? []) as CatalogRefItem[])
      setBrands((json.data?.brands ?? []) as CatalogRefItem[])
      setCollections((json.data?.collections ?? []) as CatalogRefItem[])
      setMediaList((json.data?.media ?? []) as CatalogRefItem[])
      setMeta({
        totalPages: Number(json.meta?.totalPages ?? 1),
        totalDocs: Number(json.meta?.totalDocs ?? json.data?.products?.length ?? 0),
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch catalog.')
    } finally {
      setLoading(false)
    }
  }, [q, status, category, page])

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchProducts()
    }, 150)
    return () => clearTimeout(timer)
  }, [fetchProducts])

  const handleArchive = async () => {
    if (!archiveTarget) return
    setArchiving(true)
    try {
      const res = await fetch(`/api/admin/products/${archiveTarget.id}`, {
        method: 'DELETE',
      })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Failed to archive product.')
      }
      toast.success(`Archived "${archiveTarget.title}"`)
      setArchiveTarget(null)
      void fetchProducts()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Archive failed.')
    } finally {
      setArchiving(false)
    }
  }

  const handleCsvImport = async (e: React.FormEvent) => {
    e.preventDefault()
    setCsvImporting(true)
    try {
      const res = await fetch('/api/admin/products/csv', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csv: csvText }),
      })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'CSV import failed.')
      }
      const updatedCount = Number(json.data?.updatedCount ?? 0)
      const errors = (json.data?.errors ?? []) as string[]
      toast.success(`Updated ${updatedCount} SKU(s)${errors.length ? ` (${errors.length} warning)` : ''}`)
      setCsvOpen(false)
      void fetchProducts()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'CSV import failed.')
    } finally {
      setCsvImporting(false)
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Catalog & Merchandising"
        title="Products & SKUs"
        description="Manage product catalog, pricing, GST slabs, variant stock, media galleries, SEO fields, and bulk CSV updates."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/api/admin/products/csv"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-hairline bg-surface px-3 text-xs font-medium text-ink hover:bg-stone-soft"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </a>
            {canWrite && (
              <>
                <button
                  type="button"
                  onClick={() => setCsvOpen(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-hairline bg-surface px-3 text-xs font-medium text-ink hover:bg-stone-soft"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Import CSV
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingProduct(null)
                    setDrawerOpen(true)
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-ink px-4 text-xs font-medium text-canvas hover:opacity-90"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Product
                </button>
              </>
            )}
          </div>
        }
      />

      <DataTableToolbar
        searchValue={q}
        onSearchChange={(val) => {
          setQ(val)
          setPage(1)
        }}
        searchPlaceholder="Search title, slug, HSN code..."
        onRefresh={() => void fetchProducts()}
        refreshing={loading}
        filters={
          <>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value)
                setPage(1)
              }}
              className="h-9 rounded-xl border border-hairline bg-canvas px-3 text-xs text-ink"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="draft">Draft</option>
              <option value="archived">Archived</option>
            </select>
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value)
                setPage(1)
              }}
              className="h-9 rounded-xl border border-hairline bg-canvas px-3 text-xs text-ink"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name || c.title}
                </option>
              ))}
            </select>
          </>
        }
      />

      {error && <ErrorBanner message={error} onRetry={() => void fetchProducts()} />}

      <div className="overflow-hidden rounded-2xl border border-hairline bg-surface">
        {products.length === 0 && !loading ? (
          <div className="p-6">
            <EmptyState
              title="No products matched"
              description="Adjust filters or create your first product."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-hairline bg-stone-soft/50 font-mono text-[10px] text-muted uppercase">
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Category / Brand</th>
                  <th className="px-4 py-3">HSN / GST</th>
                  <th className="px-4 py-3 text-right">Starting Price</th>
                  <th className="px-4 py-3 text-right">Stock</th>
                  <th className="px-4 py-3">Status</th>
                  {canWrite && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {products.map((p) => {
                  const firstImg = p.images?.[0]?.image
                  const thumbUrl =
                    firstImg && typeof firstImg === 'object' ? firstImg.url : undefined
                  const skuCount = variants.filter((v) => {
                    const pid = typeof v.product === 'string' ? v.product : v.product?.id
                    return pid === p.id
                  }).length

                  return (
                    <tr key={p.id} className="hover:bg-stone-soft/40">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-hairline bg-stone-soft">
                            {thumbUrl ? (
                              <Image
                                src={thumbUrl}
                                alt={p.title}
                                fill
                                sizes="40px"
                                className="object-cover"
                              />
                            ) : null}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-ink">{p.title}</p>
                            <p className="truncate font-mono text-[11px] text-muted">
                              /{p.slug} · {skuCount} SKU(s)
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-ink">{relLabel(p.category)}</p>
                        <p className="text-[11px] text-muted">{relLabel(p.brand)}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-muted">
                        HSN {p.hsnCode} · {p.gstRate}%
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-ink">
                        {formatINR(Number(p.basePrice ?? 0))}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-ink">
                        {Number(p.totalStock ?? 0)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge value={p.status} />
                      </td>
                      {canWrite && (
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingProduct(p)
                                setDrawerOpen(true)
                              }}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-hairline bg-canvas px-2.5 font-medium text-ink hover:bg-stone-soft"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              Edit
                            </button>
                            {p.status !== 'archived' && (
                              <button
                                type="button"
                                onClick={() => setArchiveTarget(p)}
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-hairline bg-canvas px-2.5 text-muted hover:bg-stone-soft hover:text-rose-600"
                                title="Archive product"
                              >
                                <Archive className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        <PaginationBar
          page={page}
          totalPages={meta.totalPages}
          totalDocs={meta.totalDocs}
          onPageChange={setPage}
        />
      </div>

      <ProductEditorDrawer
        open={drawerOpen}
        product={editingProduct}
        variants={variants}
        categories={categories}
        brands={brands}
        collections={collections}
        mediaList={mediaList}
        onMediaUploaded={(m) => setMediaList((prev) => [m, ...prev])}
        onClose={() => {
          setDrawerOpen(false)
          setEditingProduct(null)
        }}
        onSaved={() => void fetchProducts()}
      />

      <ConfirmDialog
        open={archiveTarget !== null}
        title={`Archive "${archiveTarget?.title}"?`}
        description="Archived products remain preserved in existing orders and GST invoices but are hidden from the public storefront."
        confirmLabel="Archive Product"
        variant="danger"
        loading={archiving}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={() => void handleArchive()}
      />

      {csvOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCsvImport}
            className="w-full max-w-lg rounded-2xl border border-hairline bg-surface p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-2xl text-ink">Bulk CSV Price & Stock Import</h3>
                <p className="mt-1 text-xs text-muted">
                  Paste CSV rows with columns <code className="rounded bg-stone-soft px-1">sku,price_inr,stock</code>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCsvOpen(false)}
                className="rounded-lg p-1 text-muted hover:bg-stone-soft"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={8}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="mt-4 w-full rounded-xl border border-hairline bg-canvas p-3 font-mono text-xs text-ink"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCsvOpen(false)}
                className="inline-flex h-9 items-center rounded-xl border border-hairline bg-canvas px-4 text-xs font-medium text-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={csvImporting}
                className="inline-flex h-9 items-center rounded-xl bg-ink px-4 text-xs font-medium text-canvas disabled:opacity-50"
              >
                {csvImporting ? 'Importing...' : 'Run CSV Import'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
