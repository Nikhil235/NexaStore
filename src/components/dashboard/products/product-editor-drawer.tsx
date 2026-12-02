'use client'

import { useEffect, useState } from 'react'
import { Plus, Trash2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { SlideOver } from '@/components/dashboard/ui/slide-over'

export interface CatalogRefItem {
  id: string
  name?: string
  title?: string
  slug?: string
  url?: string
  alt?: string
  filename?: string
}

export interface AdminVariantRecord {
  id: string
  product: string | { id: string }
  title: string
  sku: string
  optionColor?: string | null
  colorHex?: string | null
  optionEdition?: string | null
  price: number
  compareAtPrice?: number | null
  costPrice?: number | null
  stock: number
  reservedStock?: number
  lowStockThreshold?: number
  isActive?: boolean
}

export interface AdminProductRecord {
  id: string
  title: string
  slug: string
  status: 'draft' | 'active' | 'archived'
  category: string | { id: string; name?: string }
  brand?: string | { id: string; name?: string } | null
  collections?: Array<string | { id: string; title?: string }>
  shortDescription: string
  description: string
  basePrice?: number
  compareAtPrice?: number | null
  totalStock?: number
  hsnCode: string
  gstRate: '0' | '5' | '12' | '18' | '28'
  returnWindowDays?: number
  warranty?: string
  codEligible?: boolean
  isFeatured?: boolean
  isNewArrival?: boolean
  isBestSeller?: boolean
  productTags?: Array<{ tag: string }>
  images?: Array<{
    image: string | { id: string; url?: string; alt?: string }
    alt?: string
    isPrimary?: boolean
  }>
  seoTitle?: string | null
  seoDescription?: string | null
}

function relId(val: unknown): string {
  if (typeof val === 'string') return val
  if (val && typeof val === 'object' && 'id' in val) return String((val as { id: unknown }).id)
  return ''
}

interface EditableVariantRow {
  id?: string
  sku: string
  title: string
  price: string
  compareAtPrice: string
  costPrice: string
  stock: string
  lowStockThreshold: string
  isActive: boolean
}

export function ProductEditorDrawer({
  open,
  product,
  variants,
  categories,
  brands,
  collections,
  mediaList,
  onMediaUploaded,
  onClose,
  onSaved,
}: {
  open: boolean
  product: AdminProductRecord | null
  variants: AdminVariantRecord[]
  categories: CatalogRefItem[]
  brands: CatalogRefItem[]
  collections: CatalogRefItem[]
  mediaList: CatalogRefItem[]
  onMediaUploaded: (m: CatalogRefItem) => void
  onClose: () => void
  onSaved: () => void
}) {
  const isEdit = Boolean(product)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)

  const [title, setTitle] = useState('')
  const [slug, setSlug] = useState('')
  const [status, setStatus] = useState<'draft' | 'active' | 'archived'>('active')
  const [category, setCategory] = useState('')
  const [brand, setBrand] = useState('')
  const [selectedCollections, setSelectedCollections] = useState<string[]>([])
  const [shortDescription, setShortDescription] = useState('')
  const [description, setDescription] = useState('')
  const [hsnCode, setHsnCode] = useState('8518')
  const [gstRate, setGstRate] = useState<'0' | '5' | '12' | '18' | '28'>('18')
  const [returnWindowDays, setReturnWindowDays] = useState('14')
  const [warranty, setWarranty] = useState('1 Year NexaStore India Warranty')
  const [tagsText, setTagsText] = useState('')
  const [codEligible, setCodEligible] = useState(true)
  const [isFeatured, setIsFeatured] = useState(false)
  const [isNewArrival, setIsNewArrival] = useState(false)
  const [isBestSeller, setIsBestSeller] = useState(false)
  const [seoTitle, setSeoTitle] = useState('')
  const [seoDescription, setSeoDescription] = useState('')
  const [selectedMediaIds, setSelectedMediaIds] = useState<string[]>([])
  const [variantRows, setVariantRows] = useState<EditableVariantRow[]>([])

  useEffect(() => {
    if (!open) return
    if (product) {
      setTitle(product.title ?? '')
      setSlug(product.slug ?? '')
      setStatus(product.status ?? 'active')
      setCategory(relId(product.category) || categories[0]?.id || '')
      setBrand(relId(product.brand))
      setSelectedCollections((product.collections ?? []).map(relId).filter(Boolean))
      setShortDescription(product.shortDescription ?? '')
      setDescription(product.description ?? '')
      setHsnCode(product.hsnCode ?? '8518')
      setGstRate((String(product.gstRate ?? '18') as '0' | '5' | '12' | '18' | '28') || '18')
      setReturnWindowDays(String(product.returnWindowDays ?? 14))
      setWarranty(product.warranty ?? '1 Year NexaStore India Warranty')
      setTagsText((product.productTags ?? []).map((t) => t.tag).join(', '))
      setCodEligible(product.codEligible !== false)
      setIsFeatured(Boolean(product.isFeatured))
      setIsNewArrival(Boolean(product.isNewArrival))
      setIsBestSeller(Boolean(product.isBestSeller))
      setSeoTitle(product.seoTitle ?? '')
      setSeoDescription(product.seoDescription ?? '')
      setSelectedMediaIds((product.images ?? []).map((img) => relId(img.image)).filter(Boolean))

      const prodVariants = variants.filter((v) => relId(v.product) === product.id)
      setVariantRows(
        prodVariants.map((v) => ({
          id: v.id,
          sku: v.sku,
          title: v.title,
          price: String(v.price ?? 0),
          compareAtPrice: v.compareAtPrice ? String(v.compareAtPrice) : '',
          costPrice: v.costPrice ? String(v.costPrice) : '',
          stock: String(v.stock ?? 0),
          lowStockThreshold: String(v.lowStockThreshold ?? 5),
          isActive: v.isActive !== false,
        })),
      )
    } else {
      setTitle('')
      setSlug('')
      setStatus('active')
      setCategory(categories[0]?.id ?? '')
      setBrand(brands[0]?.id ?? '')
      setSelectedCollections([])
      setShortDescription('')
      setDescription('')
      setHsnCode('8518')
      setGstRate('18')
      setReturnWindowDays('14')
      setWarranty('1 Year NexaStore India Warranty')
      setTagsText('')
      setCodEligible(true)
      setIsFeatured(false)
      setIsNewArrival(true)
      setIsBestSeller(false)
      setSeoTitle('')
      setSeoDescription('')
      setSelectedMediaIds([])
      setVariantRows([
        {
          sku: `NX-${Date.now().toString().slice(-5)}`,
          title: 'Standard Edition',
          price: '4999',
          compareAtPrice: '',
          costPrice: '',
          stock: '15',
          lowStockThreshold: '5',
          isActive: true,
        },
      ])
    }
  }, [open, product, variants, categories, brands])

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('alt', title || file.name)
      const res = await fetch('/api/admin/media', { method: 'POST', body: fd })
      const json = await res.json()
      if (!res.ok || !json?.success || !json.data?.media) {
        throw new Error(json?.error?.message || 'Image upload failed.')
      }
      const created = json.data.media as CatalogRefItem
      onMediaUploaded(created)
      setSelectedMediaIds((prev) => [...prev, created.id])
      toast.success('Image uploaded & attached')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Upload failed.')
    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  const addEmptyVariant = () => {
    setVariantRows((prev) => [
      ...prev,
      {
        sku: `NX-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
        title: 'New Variant',
        price: prev[0]?.price || '4999',
        compareAtPrice: '',
        costPrice: '',
        stock: '10',
        lowStockThreshold: '5',
        isActive: true,
      },
    ])
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!category) {
      toast.error('Please select a category.')
      return
    }
    if (variantRows.length === 0) {
      toast.error('At least one variant is required.')
      return
    }

    setSaving(true)
    try {
      const productTags = tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
      const images = selectedMediaIds.map((mediaId, idx) => ({
        image: mediaId,
        alt: title,
        isPrimary: idx === 0,
      }))

      if (!isEdit) {
        const res = await fetch('/api/admin/products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            slug: slug || undefined,
            status,
            category,
            brand: brand || undefined,
            collections: selectedCollections,
            shortDescription,
            description,
            hsnCode,
            gstRate,
            returnWindowDays: Number(returnWindowDays) || 14,
            warranty,
            codEligible,
            isFeatured,
            isNewArrival,
            isBestSeller,
            productTags,
            images,
            seoTitle: seoTitle || undefined,
            seoDescription: seoDescription || undefined,
            variants: variantRows.map((v) => ({
              sku: v.sku,
              title: v.title,
              price: Number(v.price),
              compareAtPrice: v.compareAtPrice ? Number(v.compareAtPrice) : null,
              costPrice: v.costPrice ? Number(v.costPrice) : null,
              stock: Number(v.stock),
              lowStockThreshold: Number(v.lowStockThreshold) || 5,
            })),
          }),
        })
        const json = await res.json()
        if (!res.ok || !json?.success) {
          throw new Error(json?.error?.message || 'Unable to create product.')
        }
        toast.success(`Created "${title}"`)
      } else if (product) {
        const variantUpdates = variantRows
          .filter((v) => Boolean(v.id))
          .map((v) => ({
            id: v.id!,
            title: v.title,
            price: Number(v.price),
            compareAtPrice: v.compareAtPrice ? Number(v.compareAtPrice) : null,
            costPrice: v.costPrice ? Number(v.costPrice) : null,
            stock: Number(v.stock),
            lowStockThreshold: Number(v.lowStockThreshold) || 5,
            isActive: v.isActive,
          }))

        const newVariants = variantRows
          .filter((v) => !v.id)
          .map((v) => ({
            sku: v.sku,
            title: v.title,
            price: Number(v.price),
            compareAtPrice: v.compareAtPrice ? Number(v.compareAtPrice) : null,
            costPrice: v.costPrice ? Number(v.costPrice) : null,
            stock: Number(v.stock),
            lowStockThreshold: Number(v.lowStockThreshold) || 5,
          }))

        const res = await fetch(`/api/admin/products/${product.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            slug: slug || undefined,
            status,
            category,
            brand: brand || null,
            collections: selectedCollections,
            shortDescription,
            description,
            hsnCode,
            gstRate,
            returnWindowDays: Number(returnWindowDays) || 14,
            warranty,
            codEligible,
            isFeatured,
            isNewArrival,
            isBestSeller,
            productTags,
            images,
            seoTitle: seoTitle || null,
            seoDescription: seoDescription || null,
            variantUpdates,
            newVariants,
          }),
        })
        const json = await res.json()
        if (!res.ok || !json?.success) {
          throw new Error(json?.error?.message || 'Unable to update product.')
        }
        toast.success(`Updated "${title}"`)
      }

      onSaved()
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <SlideOver
      open={open}
      onClose={onClose}
      title={isEdit ? `Edit ${product?.title}` : 'Create Product'}
      subtitle={isEdit ? `Slug: /products/${product?.slug}` : 'Add a new product & SKU variants'}
      footer={
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center rounded-xl border border-hairline bg-canvas px-4 text-xs font-medium text-ink hover:bg-stone-soft"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="product-editor-form"
            disabled={saving}
            className="inline-flex h-9 items-center rounded-xl bg-ink px-5 text-xs font-medium text-canvas hover:opacity-90 disabled:opacity-50"
          >
            {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Product'}
          </button>
        </div>
      }
    >
      <form id="product-editor-form" onSubmit={handleSubmit} className="space-y-6 text-xs">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="text-muted">Product Title *</span>
            <input
              type="text"
              required
              minLength={3}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 h-9 w-full rounded-xl border border-hairline bg-surface px-3 text-ink"
            />
          </label>

          <label className="block">
            <span className="text-muted">Slug</span>
            <input
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="auto-generated-from-title"
              className="mt-1 h-9 w-full rounded-xl border border-hairline bg-surface px-3 font-mono text-ink"
            />
          </label>

          <label className="block">
            <span className="text-muted">Catalog Status</span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as 'draft' | 'active' | 'archived')}
              className="mt-1 h-9 w-full rounded-xl border border-hairline bg-surface px-3 text-ink"
            >
              <option value="active">Active</option>
              <option value="draft">Draft</option>
              <option value="archived">Archived</option>
            </select>
          </label>

          <label className="block">
            <span className="text-muted">Category *</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              required
              className="mt-1 h-9 w-full rounded-xl border border-hairline bg-surface px-3 text-ink"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name || c.title}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-muted">Brand</span>
            <select
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              className="mt-1 h-9 w-full rounded-xl border border-hairline bg-surface px-3 text-ink"
            >
              <option value="">— Unassigned —</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name || b.title}
                </option>
              ))}
            </select>
          </label>
        </div>

        {collections.length > 0 && (
          <div>
            <span className="text-muted">Collections</span>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {collections.map((col) => {
                const checked = selectedCollections.includes(col.id)
                return (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() =>
                      setSelectedCollections((prev) =>
                        checked ? prev.filter((id) => id !== col.id) : [...prev, col.id],
                      )
                    }
                    className={`rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                      checked
                        ? 'border-ink bg-ink text-canvas'
                        : 'border-hairline bg-surface text-muted hover:text-ink'
                    }`}
                  >
                    {col.title || col.name}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        <div className="space-y-3">
          <label className="block">
            <span className="text-muted">Short Summary *</span>
            <textarea
              required
              minLength={5}
              rows={2}
              value={shortDescription}
              onChange={(e) => setShortDescription(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hairline bg-surface p-3 text-ink"
            />
          </label>
          <label className="block">
            <span className="text-muted">Full Description *</span>
            <textarea
              required
              minLength={10}
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hairline bg-surface p-3 text-ink"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label className="block">
            <span className="text-muted">HSN Code *</span>
            <input
              type="text"
              required
              value={hsnCode}
              onChange={(e) => setHsnCode(e.target.value)}
              className="mt-1 h-9 w-full rounded-xl border border-hairline bg-surface px-3 font-mono text-ink"
            />
          </label>
          <label className="block">
            <span className="text-muted">GST Slab *</span>
            <select
              value={gstRate}
              onChange={(e) => setGstRate(e.target.value as '0' | '5' | '12' | '18' | '28')}
              className="mt-1 h-9 w-full rounded-xl border border-hairline bg-surface px-3 text-ink"
            >
              <option value="0">0% Exempt</option>
              <option value="5">5%</option>
              <option value="12">12%</option>
              <option value="18">18%</option>
              <option value="28">28%</option>
            </select>
          </label>
          <label className="block">
            <span className="text-muted">Return Days</span>
            <input
              type="number"
              min={0}
              max={90}
              value={returnWindowDays}
              onChange={(e) => setReturnWindowDays(e.target.value)}
              className="mt-1 h-9 w-full rounded-xl border border-hairline bg-surface px-3 text-ink"
            />
          </label>
          <label className="block">
            <span className="text-muted">Tags (comma separated)</span>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="audio, usb-c, flagship"
              className="mt-1 h-9 w-full rounded-xl border border-hairline bg-surface px-3 text-ink"
            />
          </label>
        </div>

        <label className="block">
          <span className="text-muted">Warranty Copy</span>
          <input
            type="text"
            value={warranty}
            onChange={(e) => setWarranty(e.target.value)}
            className="mt-1 h-9 w-full rounded-xl border border-hairline bg-surface px-3 text-ink"
          />
        </label>

        <div className="flex flex-wrap gap-4 rounded-xl border border-hairline bg-surface p-3">
          <label className="flex items-center gap-2 text-ink">
            <input type="checkbox" checked={codEligible} onChange={(e) => setCodEligible(e.target.checked)} />
            COD Eligible
          </label>
          <label className="flex items-center gap-2 text-ink">
            <input type="checkbox" checked={isFeatured} onChange={(e) => setIsFeatured(e.target.checked)} />
            Featured
          </label>
          <label className="flex items-center gap-2 text-ink">
            <input type="checkbox" checked={isNewArrival} onChange={(e) => setIsNewArrival(e.target.checked)} />
            New Arrival
          </label>
          <label className="flex items-center gap-2 text-ink">
            <input type="checkbox" checked={isBestSeller} onChange={(e) => setIsBestSeller(e.target.checked)} />
            Best Seller
          </label>
        </div>

        {/* Images */}
        <div className="space-y-3 rounded-2xl border border-hairline bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-mono text-[10px] tracking-wider text-muted uppercase">
                Product Gallery Images ({selectedMediaIds.length} selected)
              </p>
            </div>
            <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-hairline bg-canvas px-3 text-xs font-medium text-ink hover:bg-stone-soft">
              <Upload className="h-3.5 w-3.5" />
              {uploading ? 'Uploading...' : 'Upload Image'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/avif,image/svg+xml"
                onChange={handleUploadImage}
                className="hidden"
                disabled={uploading}
              />
            </label>
          </div>
          <div className="grid max-h-44 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-5">
            {mediaList.map((m) => {
              const selected = selectedMediaIds.includes(m.id)
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    setSelectedMediaIds((prev) =>
                      selected ? prev.filter((id) => id !== m.id) : [...prev, m.id],
                    )
                  }
                  className={`group relative overflow-hidden rounded-xl border p-1 text-left transition ${
                    selected ? 'border-bronze ring-2 ring-bronze/30' : 'border-hairline opacity-75 hover:opacity-100'
                  }`}
                >
                  {m.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={m.url}
                      alt={m.alt || m.filename || 'Media'}
                      className="h-14 w-full rounded-lg object-cover"
                    />
                  ) : (
                    <div className="flex h-14 items-center justify-center rounded-lg bg-stone-soft text-[10px]">
                      {m.filename}
                    </div>
                  )}
                  <p className="mt-1 truncate px-0.5 text-[10px] text-ink">{m.alt || m.filename}</p>
                </button>
              )
            })}
          </div>
        </div>

        {/* Variants */}
        <div className="space-y-3 rounded-2xl border border-hairline bg-surface p-4">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] tracking-wider text-muted uppercase">
              SKU Variants ({variantRows.length})
            </p>
            <button
              type="button"
              onClick={addEmptyVariant}
              className="inline-flex h-8 items-center gap-1 rounded-xl border border-hairline bg-canvas px-3 text-xs font-medium text-ink hover:bg-stone-soft"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Variant
            </button>
          </div>

          <div className="space-y-3">
            {variantRows.map((v, idx) => (
              <div key={v.id ?? `new-${idx}`} className="rounded-xl border border-hairline bg-canvas p-3">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-6">
                  <label className="block sm:col-span-2">
                    <span className="text-[11px] text-muted">Variant Title</span>
                    <input
                      type="text"
                      required
                      value={v.title}
                      onChange={(e) =>
                        setVariantRows((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, title: e.target.value } : row)),
                        )
                      }
                      className="mt-0.5 h-8 w-full rounded-lg border border-hairline bg-surface px-2.5 text-xs text-ink"
                    />
                  </label>
                  <label className="block sm:col-span-2">
                    <span className="text-[11px] text-muted">SKU</span>
                    <input
                      type="text"
                      required
                      disabled={Boolean(v.id)}
                      value={v.sku}
                      onChange={(e) =>
                        setVariantRows((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, sku: e.target.value } : row)),
                        )
                      }
                      className="mt-0.5 h-8 w-full rounded-lg border border-hairline bg-surface px-2.5 font-mono text-xs text-ink disabled:opacity-60"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-muted">Price (₹)</span>
                    <input
                      type="number"
                      min={1}
                      required
                      value={v.price}
                      onChange={(e) =>
                        setVariantRows((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, price: e.target.value } : row)),
                        )
                      }
                      className="mt-0.5 h-8 w-full rounded-lg border border-hairline bg-surface px-2.5 text-xs text-ink"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-muted">Stock</span>
                    <input
                      type="number"
                      min={0}
                      required
                      value={v.stock}
                      onChange={(e) =>
                        setVariantRows((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, stock: e.target.value } : row)),
                        )
                      }
                      className="mt-0.5 h-8 w-full rounded-lg border border-hairline bg-surface px-2.5 text-xs text-ink"
                    />
                  </label>
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="number"
                      min={0}
                      placeholder="Compare MRP (₹)"
                      value={v.compareAtPrice}
                      onChange={(e) =>
                        setVariantRows((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, compareAtPrice: e.target.value } : row,
                          ),
                        )
                      }
                      className="h-7 w-32 rounded-lg border border-hairline bg-surface px-2 text-[11px] text-ink"
                    />
                    <input
                      type="number"
                      min={0}
                      placeholder="Cost Price (₹)"
                      value={v.costPrice}
                      onChange={(e) =>
                        setVariantRows((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, costPrice: e.target.value } : row,
                          ),
                        )
                      }
                      className="h-7 w-28 rounded-lg border border-hairline bg-surface px-2 text-[11px] text-ink"
                    />
                    <label className="flex items-center gap-1.5 text-[11px] text-muted">
                      <input
                        type="checkbox"
                        checked={v.isActive}
                        onChange={(e) =>
                          setVariantRows((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, isActive: e.target.checked } : row,
                            ),
                          )
                        }
                      />
                      Active
                    </label>
                  </div>
                  {!v.id && variantRows.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setVariantRows((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="inline-flex items-center gap-1 text-[11px] text-rose-600 hover:underline"
                    >
                      <Trash2 className="h-3 w-3" />
                      Remove
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* SEO */}
        <div className="space-y-3 rounded-2xl border border-hairline bg-surface p-4">
          <p className="font-mono text-[10px] tracking-wider text-muted uppercase">SEO Metadata</p>
          <label className="block">
            <span className="text-muted">SEO Title</span>
            <input
              type="text"
              value={seoTitle}
              onChange={(e) => setSeoTitle(e.target.value)}
              className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
            />
          </label>
          <label className="block">
            <span className="text-muted">SEO Description</span>
            <textarea
              rows={2}
              value={seoDescription}
              onChange={(e) => setSeoDescription(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hairline bg-canvas p-3 text-ink"
            />
          </label>
        </div>
      </form>
    </SlideOver>
  )
}
