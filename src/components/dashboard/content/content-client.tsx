'use client'

import Image from 'next/image'
import { useCallback, useEffect, useState } from 'react'
import { Copy, Edit3, Plus, Save, Trash2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/dashboard/ui/page-header'
import { StatusBadge } from '@/components/dashboard/ui/status-badge'
import { SlideOver } from '@/components/dashboard/ui/slide-over'
import { ConfirmDialog } from '@/components/dashboard/ui/confirm-dialog'
import { EmptyState, ErrorBanner } from '@/components/dashboard/ui/empty-state'

interface MediaDoc {
  id: string
  alt: string
  filename?: string
  url?: string
  width?: number
  height?: number
}

interface PageSection {
  id?: string
  heading: string
  body: string
}

interface PageDoc {
  id: string
  title: string
  slug: string
  pageType: 'policy' | 'informational'
  summary?: string
  lastUpdatedLabel?: string
  _status?: 'draft' | 'published'
  sections?: PageSection[]
  seoTitle?: string
  seoDescription?: string
}

interface HomeContentDoc {
  announcementBarText?: string
  heroEyebrow?: string
  heroHeadline?: string
  heroSubheadline?: string
  heroCtaLabel?: string
  heroCtaHref?: string
  heroSecondaryCtaLabel?: string
  heroSecondaryCtaHref?: string
  heroImage?: string | { id: string } | null
  promoEyebrow?: string
  promoTitle?: string
  promoBody?: string
  promoCodeHighlight?: string
  promoCtaLabel?: string
  promoCtaHref?: string
  promoImage?: string | { id: string } | null
  testimonials?: Array<{
    quote: string
    author: string
    city: string
    role?: string
    verifiedProduct?: string
  }>
  faqs?: Array<{
    category: 'Orders & Delivery' | 'Payments & GST' | 'Returns & Warranty' | 'Cash on Delivery (COD)'
    question: string
    answer: string
  }>
}

function relId(v: unknown): string {
  if (typeof v === 'string') return v
  if (v && typeof v === 'object' && 'id' in v) return String((v as { id: unknown }).id)
  return ''
}

export function ContentClient() {
  const [tab, setTab] = useState<'homepage' | 'pages' | 'media'>('homepage')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [home, setHome] = useState<HomeContentDoc>({})
  const [pages, setPages] = useState<PageDoc[]>([])
  const [media, setMedia] = useState<MediaDoc[]>([])

  // Page editor state
  const [pageDrawerOpen, setPageDrawerOpen] = useState(false)
  const [editingPage, setEditingPage] = useState<PageDoc | null>(null)
  const [pageTitle, setPageTitle] = useState('')
  const [pageSlug, setPageSlug] = useState('')
  const [pageType, setPageType] = useState<'policy' | 'informational'>('policy')
  const [pageStatus, setPageStatus] = useState<'draft' | 'published'>('published')
  const [pageSummary, setPageSummary] = useState('')
  const [pageUpdatedLabel, setPageUpdatedLabel] = useState('April 2026')
  const [pageSections, setPageSections] = useState<PageSection[]>([])
  const [pageSeoTitle, setPageSeoTitle] = useState('')
  const [pageSeoDescription, setPageSeoDescription] = useState('')
  const [deletePageTarget, setDeletePageTarget] = useState<PageDoc | null>(null)

  // Media upload/delete
  const [uploading, setUploading] = useState(false)
  const [mediaAltInput, setMediaAltInput] = useState('')
  const [deleteMediaTarget, setDeleteMediaTarget] = useState<MediaDoc | null>(null)

  const fetchContent = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/admin/content', { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Failed to load content.')
      }
      setHome((json.data?.homeContent ?? {}) as HomeContentDoc)
      setPages((json.data?.pages ?? []) as PageDoc[])
      setMedia((json.data?.media ?? []) as MediaDoc[])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch storefront content.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchContent()
  }, [fetchContent])

  const saveHomeContent = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const payloadData = {
        announcementBarText: home.announcementBarText ?? '',
        heroEyebrow: home.heroEyebrow ?? '',
        heroHeadline: home.heroHeadline ?? '',
        heroSubheadline: home.heroSubheadline ?? '',
        heroCtaLabel: home.heroCtaLabel ?? '',
        heroCtaHref: home.heroCtaHref ?? '',
        heroSecondaryCtaLabel: home.heroSecondaryCtaLabel ?? '',
        heroSecondaryCtaHref: home.heroSecondaryCtaHref ?? '',
        heroImage: relId(home.heroImage) || null,
        promoEyebrow: home.promoEyebrow ?? '',
        promoTitle: home.promoTitle ?? '',
        promoBody: home.promoBody ?? '',
        promoCodeHighlight: home.promoCodeHighlight ?? '',
        promoCtaLabel: home.promoCtaLabel ?? '',
        promoCtaHref: home.promoCtaHref ?? '',
        promoImage: relId(home.promoImage) || null,
        testimonials: home.testimonials ?? [],
        faqs: home.faqs ?? [],
      }
      const res = await fetch('/api/admin/content', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: 'home-content', data: payloadData }),
      })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Failed to save homepage content.')
      }
      toast.success('Homepage editorial content published')
      void fetchContent()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed.')
    } finally {
      setSaving(false)
    }
  }

  const openPageEditor = (doc: PageDoc | null) => {
    setEditingPage(doc)
    if (doc) {
      setPageTitle(doc.title)
      setPageSlug(doc.slug)
      setPageType(doc.pageType ?? 'policy')
      setPageStatus(doc._status ?? 'published')
      setPageSummary(doc.summary ?? '')
      setPageUpdatedLabel(doc.lastUpdatedLabel ?? 'April 2026')
      setPageSections(doc.sections?.length ? doc.sections : [{ heading: 'Overview', body: '' }])
      setPageSeoTitle(doc.seoTitle ?? '')
      setPageSeoDescription(doc.seoDescription ?? '')
    } else {
      setPageTitle('')
      setPageSlug('')
      setPageType('policy')
      setPageStatus('published')
      setPageSummary('')
      setPageUpdatedLabel('April 2026')
      setPageSections([{ heading: 'Policy Overview', body: 'Detailed policy terms...' }])
      setPageSeoTitle('')
      setPageSeoDescription('')
    }
    setPageDrawerOpen(true)
  }

  const savePage = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const cleanSections = pageSections.filter((s) => s.heading.trim() && s.body.trim())
      const payloadData = {
        title: pageTitle,
        slug: pageSlug || undefined,
        pageType,
        _status: pageStatus,
        summary: pageSummary,
        lastUpdatedLabel: pageUpdatedLabel,
        sections: cleanSections,
        seoTitle: pageSeoTitle || null,
        seoDescription: pageSeoDescription || null,
      }

      const res = await fetch('/api/admin/content', {
        method: editingPage ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          editingPage
            ? { target: 'page', id: editingPage.id, data: payloadData }
            : payloadData,
        ),
      })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Unable to save page.')
      }
      toast.success(editingPage ? `Updated "${pageTitle}"` : `Created "${pageTitle}"`)
      setPageDrawerOpen(false)
      void fetchContent()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed.')
    } finally {
      setSaving(false)
    }
  }

  const handleDeletePage = async () => {
    if (!deletePageTarget) return
    setSaving(true)
    try {
      const res = await fetch(`/api/admin/content?id=${encodeURIComponent(deletePageTarget.id)}`, {
        method: 'DELETE',
      })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Failed to delete page.')
      }
      toast.success(`Deleted "${deletePageTarget.title}"`)
      setDeletePageTarget(null)
      void fetchContent()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed.')
    } finally {
      setSaving(false)
    }
  }

  const handleMediaUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('alt', mediaAltInput.trim() || file.name)
      const res = await fetch('/api/admin/media', { method: 'POST', body: fd })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Upload failed.')
      }
      toast.success('Media asset uploaded')
      setMediaAltInput('')
      void fetchContent()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Upload failed.')
    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  const handleDeleteMedia = async () => {
    if (!deleteMediaTarget) return
    setSaving(true)
    try {
      const res = await fetch(`/api/admin/media?id=${encodeURIComponent(deleteMediaTarget.id)}`, {
        method: 'DELETE',
      })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Delete failed.')
      }
      toast.success('Media deleted')
      setDeleteMediaTarget(null)
      void fetchContent()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Storefront Editorial & Assets"
        title="Content & Media"
        description="Manage homepage hero & promo sections, FAQs, customer testimonials, policy pages, and uploaded media."
        actions={
          <div className="flex items-center gap-1 rounded-xl border border-hairline bg-surface p-1 text-xs">
            {(['homepage', 'pages', 'media'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`rounded-lg px-3 py-1.5 font-medium capitalize transition ${
                  tab === t ? 'bg-ink text-canvas' : 'text-muted hover:text-ink'
                }`}
              >
                {t === 'pages' ? `Pages (${pages.length})` : t === 'media' ? `Media (${media.length})` : 'Homepage'}
              </button>
            ))}
          </div>
        }
      />

      {error && <ErrorBanner message={error} onRetry={() => void fetchContent()} />}

      {loading && (
        <div className="h-64 animate-pulse rounded-2xl border border-hairline bg-surface" />
      )}

      {!loading && tab === 'homepage' && (
        <form onSubmit={saveHomeContent} className="space-y-6 text-xs">
          <div className="rounded-2xl border border-hairline bg-surface p-5 space-y-4">
            <h2 className="font-display text-2xl text-ink">Announcement & Hero Section</h2>
            <label className="block">
              <span className="text-muted">Announcement Bar Text</span>
              <input
                type="text"
                value={home.announcementBarText ?? ''}
                onChange={(e) => setHome((prev) => ({ ...prev, announcementBarText: e.target.value }))}
                className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
              />
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-muted">Hero Eyebrow</span>
                <input
                  type="text"
                  value={home.heroEyebrow ?? ''}
                  onChange={(e) => setHome((prev) => ({ ...prev, heroEyebrow: e.target.value }))}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
              <label className="block">
                <span className="text-muted">Hero Headline</span>
                <input
                  type="text"
                  value={home.heroHeadline ?? ''}
                  onChange={(e) => setHome((prev) => ({ ...prev, heroHeadline: e.target.value }))}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
            </div>
            <label className="block">
              <span className="text-muted">Hero Subheadline</span>
              <textarea
                rows={2}
                value={home.heroSubheadline ?? ''}
                onChange={(e) => setHome((prev) => ({ ...prev, heroSubheadline: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-hairline bg-canvas p-3 text-ink"
              />
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-muted">Primary CTA Label</span>
                <input
                  type="text"
                  value={home.heroCtaLabel ?? ''}
                  onChange={(e) => setHome((prev) => ({ ...prev, heroCtaLabel: e.target.value }))}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
              <label className="block">
                <span className="text-muted">Primary CTA Link</span>
                <input
                  type="text"
                  value={home.heroCtaHref ?? ''}
                  onChange={(e) => setHome((prev) => ({ ...prev, heroCtaHref: e.target.value }))}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 font-mono text-ink"
                />
              </label>
            </div>
          </div>

          <div className="rounded-2xl border border-hairline bg-surface p-5 space-y-4">
            <h2 className="font-display text-2xl text-ink">Promotional Banner</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-muted">Promo Eyebrow</span>
                <input
                  type="text"
                  value={home.promoEyebrow ?? ''}
                  onChange={(e) => setHome((prev) => ({ ...prev, promoEyebrow: e.target.value }))}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
              <label className="block">
                <span className="text-muted">Highlighted Coupon Code</span>
                <input
                  type="text"
                  value={home.promoCodeHighlight ?? ''}
                  onChange={(e) => setHome((prev) => ({ ...prev, promoCodeHighlight: e.target.value }))}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 font-mono text-ink"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-muted">Promo Title</span>
                <input
                  type="text"
                  value={home.promoTitle ?? ''}
                  onChange={(e) => setHome((prev) => ({ ...prev, promoTitle: e.target.value }))}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-muted">Promo Description</span>
                <textarea
                  rows={2}
                  value={home.promoBody ?? ''}
                  onChange={(e) => setHome((prev) => ({ ...prev, promoBody: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-hairline bg-canvas p-3 text-ink"
                />
              </label>
            </div>
          </div>

          <div className="rounded-2xl border border-hairline bg-surface p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl text-ink">
                FAQs ({home.faqs?.length ?? 0})
              </h2>
              <button
                type="button"
                onClick={() =>
                  setHome((prev) => ({
                    ...prev,
                    faqs: [
                      ...(prev.faqs ?? []),
                      { category: 'Orders & Delivery', question: '', answer: '' },
                    ],
                  }))
                }
                className="inline-flex h-8 items-center gap-1 rounded-xl border border-hairline bg-canvas px-3 font-medium text-ink"
              >
                <Plus className="h-3.5 w-3.5" />
                Add FAQ
              </button>
            </div>
            {(home.faqs ?? []).map((f, idx) => (
              <div key={idx} className="space-y-2 rounded-xl border border-hairline bg-canvas p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={f.category}
                    onChange={(e) =>
                      setHome((prev) => ({
                        ...prev,
                        faqs: (prev.faqs ?? []).map((row, i) =>
                          i === idx
                            ? {
                                ...row,
                                category: e.target.value as NonNullable<HomeContentDoc['faqs']>[number]['category'],
                              }
                            : row,
                        ),
                      }))
                    }
                    className="h-8 rounded-lg border border-hairline bg-surface px-2.5 text-ink"
                  >
                    <option value="Orders & Delivery">Orders & Delivery</option>
                    <option value="Payments & GST">Payments & GST</option>
                    <option value="Returns & Warranty">Returns & Warranty</option>
                    <option value="Cash on Delivery (COD)">Cash on Delivery (COD)</option>
                  </select>
                  <input
                    type="text"
                    required
                    placeholder="Question"
                    value={f.question}
                    onChange={(e) =>
                      setHome((prev) => ({
                        ...prev,
                        faqs: (prev.faqs ?? []).map((row, i) =>
                          i === idx ? { ...row, question: e.target.value } : row,
                        ),
                      }))
                    }
                    className="h-8 flex-1 rounded-lg border border-hairline bg-surface px-2.5 text-ink"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setHome((prev) => ({
                        ...prev,
                        faqs: (prev.faqs ?? []).filter((_, i) => i !== idx),
                      }))
                    }
                    className="p-1 text-muted hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <textarea
                  rows={2}
                  required
                  placeholder="Answer"
                  value={f.answer}
                  onChange={(e) =>
                    setHome((prev) => ({
                      ...prev,
                      faqs: (prev.faqs ?? []).map((row, i) =>
                        i === idx ? { ...row, answer: e.target.value } : row,
                      ),
                    }))
                  }
                  className="w-full rounded-lg border border-hairline bg-surface p-2.5 text-ink"
                />
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-hairline bg-surface p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl text-ink">
                Customer Testimonials ({home.testimonials?.length ?? 0})
              </h2>
              <button
                type="button"
                onClick={() =>
                  setHome((prev) => ({
                    ...prev,
                    testimonials: [
                      ...(prev.testimonials ?? []),
                      { quote: '', author: '', city: '', role: '', verifiedProduct: '' },
                    ],
                  }))
                }
                className="inline-flex h-8 items-center gap-1 rounded-xl border border-hairline bg-canvas px-3 font-medium text-ink"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Testimonial
              </button>
            </div>
            {(home.testimonials ?? []).map((t, idx) => (
              <div key={idx} className="space-y-2 rounded-xl border border-hairline bg-canvas p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Author Name"
                    value={t.author}
                    onChange={(e) =>
                      setHome((prev) => ({
                        ...prev,
                        testimonials: (prev.testimonials ?? []).map((row, i) =>
                          i === idx ? { ...row, author: e.target.value } : row,
                        ),
                      }))
                    }
                    className="h-8 flex-1 min-w-[140px] rounded-lg border border-hairline bg-surface px-2.5 text-ink"
                  />
                  <input
                    type="text"
                    required
                    placeholder="City"
                    value={t.city}
                    onChange={(e) =>
                      setHome((prev) => ({
                        ...prev,
                        testimonials: (prev.testimonials ?? []).map((row, i) =>
                          i === idx ? { ...row, city: e.target.value } : row,
                        ),
                      }))
                    }
                    className="h-8 w-36 rounded-lg border border-hairline bg-surface px-2.5 text-ink"
                  />
                  <input
                    type="text"
                    placeholder="Role / Profession"
                    value={t.role ?? ''}
                    onChange={(e) =>
                      setHome((prev) => ({
                        ...prev,
                        testimonials: (prev.testimonials ?? []).map((row, i) =>
                          i === idx ? { ...row, role: e.target.value } : row,
                        ),
                      }))
                    }
                    className="h-8 w-40 rounded-lg border border-hairline bg-surface px-2.5 text-ink"
                  />
                  <input
                    type="text"
                    placeholder="Verified Product"
                    value={t.verifiedProduct ?? ''}
                    onChange={(e) =>
                      setHome((prev) => ({
                        ...prev,
                        testimonials: (prev.testimonials ?? []).map((row, i) =>
                          i === idx ? { ...row, verifiedProduct: e.target.value } : row,
                        ),
                      }))
                    }
                    className="h-8 w-44 rounded-lg border border-hairline bg-surface px-2.5 text-ink"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setHome((prev) => ({
                        ...prev,
                        testimonials: (prev.testimonials ?? []).filter((_, i) => i !== idx),
                      }))
                    }
                    className="p-1 text-muted hover:text-rose-600"
                    aria-label="Remove testimonial"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <textarea
                  rows={2}
                  required
                  placeholder="Customer quote..."
                  value={t.quote}
                  onChange={(e) =>
                    setHome((prev) => ({
                      ...prev,
                      testimonials: (prev.testimonials ?? []).map((row, i) =>
                        i === idx ? { ...row, quote: e.target.value } : row,
                      ),
                    }))
                  }
                  className="w-full rounded-lg border border-hairline bg-surface p-2.5 text-ink"
                />
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-5 text-xs font-medium text-canvas hover:opacity-90 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Homepage Content'}
            </button>
          </div>
        </form>
      )}

      {!loading && tab === 'pages' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => openPageEditor(null)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-ink px-4 text-xs font-medium text-canvas"
            >
              <Plus className="h-3.5 w-3.5" />
              New Page
            </button>
          </div>

          <div className="overflow-hidden rounded-2xl border border-hairline bg-surface">
            {pages.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No CMS pages yet"
                  description="Create policy or informational storefront pages."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-hairline bg-stone-soft/50 font-mono text-[10px] text-muted uppercase">
                      <th className="px-4 py-3">Title & Slug</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {pages.map((p) => (
                      <tr key={p.id} className="hover:bg-stone-soft/40">
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-ink">{p.title}</p>
                          <p className="font-mono text-[11px] text-muted">/{p.slug}</p>
                        </td>
                        <td className="px-4 py-3.5 capitalize text-muted">{p.pageType}</td>
                        <td className="px-4 py-3.5">
                          <StatusBadge value={p._status || 'published'} />
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openPageEditor(p)}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-hairline bg-canvas px-2.5 text-ink"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletePageTarget(p)}
                              className="inline-flex h-8 items-center rounded-lg border border-hairline bg-canvas px-2.5 text-muted hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {!loading && tab === 'media' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline bg-surface p-4 text-xs">
            <input
              type="text"
              value={mediaAltInput}
              onChange={(e) => setMediaAltInput(e.target.value)}
              placeholder="Optional alt text for next upload..."
              className="h-9 min-w-[240px] flex-1 rounded-xl border border-hairline bg-canvas px-3 text-ink sm:max-w-sm"
            />
            <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-ink px-4 text-xs font-medium text-canvas hover:opacity-90">
              <Upload className="h-3.5 w-3.5" />
              {uploading ? 'Uploading...' : 'Upload Image'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/avif,image/svg+xml"
                onChange={handleMediaUpload}
                className="hidden"
                disabled={uploading}
              />
            </label>
          </div>

          {media.length === 0 ? (
            <EmptyState
              title="No media assets"
              description="Upload product or editorial images to manage them here."
            />
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {media.map((m) => (
                <div key={m.id} className="overflow-hidden rounded-2xl border border-hairline bg-surface">
                  <div className="relative h-36 bg-stone-soft">
                    {m.url && (
                      <Image
                        src={m.url}
                        alt={m.alt || m.filename || 'Media asset'}
                        fill
                        sizes="(max-width: 640px) 50vw, 25vw"
                        className="object-cover"
                      />
                    )}
                  </div>
                  <div className="space-y-2 p-3 text-xs">
                    <p className="truncate font-medium text-ink">{m.alt || m.filename}</p>
                    <p className="truncate font-mono text-[10px] text-muted">{m.filename}</p>
                    <div className="flex items-center justify-between gap-1 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          if (m.url) {
                            void navigator.clipboard.writeText(m.url)
                            toast.success('Copied image URL')
                          }
                        }}
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-hairline bg-canvas px-2 text-[11px] text-ink"
                      >
                        <Copy className="h-3 w-3" />
                        URL
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteMediaTarget(m)}
                        className="inline-flex h-7 items-center rounded-lg border border-hairline bg-canvas px-2 text-muted hover:text-rose-600"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <SlideOver
        open={pageDrawerOpen}
        onClose={() => setPageDrawerOpen(false)}
        title={editingPage ? `Edit "${editingPage.title}"` : 'Create Storefront Page'}
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPageDrawerOpen(false)}
              className="inline-flex h-9 items-center rounded-xl border border-hairline bg-canvas px-4 text-xs font-medium text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="cms-page-form"
              disabled={saving}
              className="inline-flex h-9 items-center rounded-xl bg-ink px-5 text-xs font-medium text-canvas disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Page'}
            </button>
          </div>
        }
      >
        <form id="cms-page-form" onSubmit={savePage} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="text-muted">Page Title *</span>
              <input
                type="text"
                required
                value={pageTitle}
                onChange={(e) => setPageTitle(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-hairline bg-surface px-3 text-ink"
              />
            </label>
            <label className="block">
              <span className="text-muted">Slug</span>
              <input
                type="text"
                value={pageSlug}
                onChange={(e) => setPageSlug(e.target.value)}
                placeholder="auto-from-title"
                className="mt-1 h-9 w-full rounded-xl border border-hairline bg-surface px-3 font-mono text-ink"
              />
            </label>
            <label className="block">
              <span className="text-muted">Publication Status</span>
              <select
                value={pageStatus}
                onChange={(e) => setPageStatus(e.target.value as 'draft' | 'published')}
                className="mt-1 h-9 w-full rounded-xl border border-hairline bg-surface px-3 text-ink"
              >
                <option value="published">Published</option>
                <option value="draft">Draft</option>
              </select>
            </label>
            <label className="block">
              <span className="text-muted">Page Type</span>
              <select
                value={pageType}
                onChange={(e) => setPageType(e.target.value as 'policy' | 'informational')}
                className="mt-1 h-9 w-full rounded-xl border border-hairline bg-surface px-3 text-ink"
              >
                <option value="policy">Policy / Legal</option>
                <option value="informational">Informational</option>
              </select>
            </label>
            <label className="block">
              <span className="text-muted">Last Updated Label</span>
              <input
                type="text"
                value={pageUpdatedLabel}
                onChange={(e) => setPageUpdatedLabel(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-hairline bg-surface px-3 text-ink"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="text-muted">Summary</span>
              <textarea
                rows={2}
                value={pageSummary}
                onChange={(e) => setPageSummary(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hairline bg-surface p-3 text-ink"
              />
            </label>
          </div>

          <div className="space-y-3 rounded-2xl border border-hairline bg-surface p-4">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] tracking-wider text-muted uppercase">
                Content Sections
              </span>
              <button
                type="button"
                onClick={() => setPageSections((prev) => [...prev, { heading: '', body: '' }])}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-hairline bg-canvas px-2.5 text-[11px] text-ink"
              >
                <Plus className="h-3 w-3" />
                Add Section
              </button>
            </div>
            {pageSections.map((sec, idx) => (
              <div key={idx} className="space-y-2 rounded-xl border border-hairline bg-canvas p-3">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Section Heading"
                    value={sec.heading}
                    onChange={(e) =>
                      setPageSections((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, heading: e.target.value } : row)),
                      )
                    }
                    className="h-8 flex-1 rounded-lg border border-hairline bg-surface px-2.5 text-ink"
                  />
                  {pageSections.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setPageSections((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1 text-muted hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <textarea
                  rows={3}
                  required
                  placeholder="Section body..."
                  value={sec.body}
                  onChange={(e) =>
                    setPageSections((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, body: e.target.value } : row)),
                    )
                  }
                  className="w-full rounded-lg border border-hairline bg-surface p-2.5 text-ink"
                />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-hairline bg-surface p-4">
            <label className="block">
              <span className="text-muted">SEO Title</span>
              <input
                type="text"
                value={pageSeoTitle}
                onChange={(e) => setPageSeoTitle(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
              />
            </label>
            <label className="block">
              <span className="text-muted">SEO Description</span>
              <textarea
                rows={2}
                value={pageSeoDescription}
                onChange={(e) => setPageSeoDescription(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hairline bg-canvas p-3 text-ink"
              />
            </label>
          </div>
        </form>
      </SlideOver>

      <ConfirmDialog
        open={deletePageTarget !== null}
        title={`Delete page "${deletePageTarget?.title}"?`}
        description="This permanently removes the CMS page from the storefront."
        confirmLabel="Delete Page"
        variant="danger"
        loading={saving}
        onCancel={() => setDeletePageTarget(null)}
        onConfirm={() => void handleDeletePage()}
      />

      <ConfirmDialog
        open={deleteMediaTarget !== null}
        title="Delete media asset?"
        description="Make sure no active products or banners still reference this image."
        confirmLabel="Delete Media"
        variant="danger"
        loading={saving}
        onCancel={() => setDeleteMediaTarget(null)}
        onConfirm={() => void handleDeleteMedia()}
      />
    </div>
  )
}
