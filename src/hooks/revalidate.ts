import { revalidatePath, revalidateTag } from 'next/cache'
import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  GlobalAfterChangeHook,
} from 'payload'

export const CACHE_TAGS = {
  PRODUCTS_LIST: 'products-list',
  product: (slug: string) => `product:${slug}`,
  CATEGORIES_LIST: 'categories-list',
  category: (slug: string) => `category:${slug}`,
  COLLECTIONS_LIST: 'collections-list',
  collection: (slug: string) => `collection:${slug}`,
  BRANDS_LIST: 'brands-list',
  PAGES_LIST: 'pages-list',
  page: (slug: string) => `page:${slug}`,
  STORE_SETTINGS: 'store-settings',
  HOME_CONTENT: 'home-content',
  MEDIA: 'media',
  reviews: (productId: string | number) => `reviews:${String(productId)}`,
} as const

export function safeRevalidateTag(tag: string) {
  try {
    revalidateTag(tag, { expire: 0 })
  } catch {
    // Ignored outside active Next.js request context (e.g., CLI seeding / build)
  }
}

export function safeRevalidatePath(path: string) {
  try {
    revalidatePath(path)
  } catch {
    // Ignored outside active Next.js request context
  }
}

export const revalidateProductAfterChange: CollectionAfterChangeHook = ({
  doc,
  previousDoc,
  req: { context },
}) => {
  if (context?.disableRevalidate) return doc
  safeRevalidateTag(CACHE_TAGS.PRODUCTS_LIST)
  if (doc?.slug) {
    safeRevalidateTag(CACHE_TAGS.product(doc.slug))
    safeRevalidatePath(`/products/${doc.slug}`)
  }
  if (previousDoc?.slug && previousDoc.slug !== doc?.slug) {
    safeRevalidateTag(CACHE_TAGS.product(previousDoc.slug))
    safeRevalidatePath(`/products/${previousDoc.slug}`)
  }
  safeRevalidatePath('/')
  safeRevalidatePath('/products')
  return doc
}

export const revalidateProductAfterDelete: CollectionAfterDeleteHook = ({
  doc,
  req: { context },
}) => {
  if (context?.disableRevalidate) return doc
  safeRevalidateTag(CACHE_TAGS.PRODUCTS_LIST)
  if (doc?.slug) {
    safeRevalidateTag(CACHE_TAGS.product(doc.slug))
    safeRevalidatePath(`/products/${doc.slug}`)
  }
  safeRevalidatePath('/')
  safeRevalidatePath('/products')
  return doc
}

export const revalidateCategoryAfterChange: CollectionAfterChangeHook = ({
  doc,
  previousDoc,
  req: { context },
}) => {
  if (context?.disableRevalidate) return doc
  safeRevalidateTag(CACHE_TAGS.CATEGORIES_LIST)
  safeRevalidateTag(CACHE_TAGS.PRODUCTS_LIST)
  if (doc?.slug) {
    safeRevalidateTag(CACHE_TAGS.category(doc.slug))
    safeRevalidatePath(`/categories/${doc.slug}`)
  }
  if (previousDoc?.slug && previousDoc.slug !== doc?.slug) {
    safeRevalidateTag(CACHE_TAGS.category(previousDoc.slug))
    safeRevalidatePath(`/categories/${previousDoc.slug}`)
  }
  safeRevalidatePath('/')
  safeRevalidatePath('/products')
  return doc
}

export const revalidateCategoryAfterDelete: CollectionAfterDeleteHook = ({
  doc,
  req: { context },
}) => {
  if (context?.disableRevalidate) return doc
  safeRevalidateTag(CACHE_TAGS.CATEGORIES_LIST)
  safeRevalidateTag(CACHE_TAGS.PRODUCTS_LIST)
  if (doc?.slug) {
    safeRevalidateTag(CACHE_TAGS.category(doc.slug))
    safeRevalidatePath(`/categories/${doc.slug}`)
  }
  safeRevalidatePath('/')
  safeRevalidatePath('/products')
  return doc
}

export const revalidateCollectionAfterChange: CollectionAfterChangeHook = ({
  doc,
  previousDoc,
  req: { context },
}) => {
  if (context?.disableRevalidate) return doc
  safeRevalidateTag(CACHE_TAGS.COLLECTIONS_LIST)
  safeRevalidateTag(CACHE_TAGS.PRODUCTS_LIST)
  if (doc?.slug) {
    safeRevalidateTag(CACHE_TAGS.collection(doc.slug))
    safeRevalidatePath(`/collections/${doc.slug}`)
  }
  if (previousDoc?.slug && previousDoc.slug !== doc?.slug) {
    safeRevalidateTag(CACHE_TAGS.collection(previousDoc.slug))
    safeRevalidatePath(`/collections/${previousDoc.slug}`)
  }
  safeRevalidatePath('/')
  safeRevalidatePath('/products')
  return doc
}

export const revalidateCollectionAfterDelete: CollectionAfterDeleteHook = ({
  doc,
  req: { context },
}) => {
  if (context?.disableRevalidate) return doc
  safeRevalidateTag(CACHE_TAGS.COLLECTIONS_LIST)
  safeRevalidateTag(CACHE_TAGS.PRODUCTS_LIST)
  if (doc?.slug) {
    safeRevalidateTag(CACHE_TAGS.collection(doc.slug))
    safeRevalidatePath(`/collections/${doc.slug}`)
  }
  safeRevalidatePath('/')
  safeRevalidatePath('/products')
  return doc
}

export const revalidateBrandAfterChange: CollectionAfterChangeHook = ({
  doc,
  req: { context },
}) => {
  if (context?.disableRevalidate) return doc
  safeRevalidateTag(CACHE_TAGS.BRANDS_LIST)
  safeRevalidateTag(CACHE_TAGS.PRODUCTS_LIST)
  safeRevalidatePath('/products')
  return doc
}

export const revalidateBrandAfterDelete: CollectionAfterDeleteHook = ({
  doc,
  req: { context },
}) => {
  if (context?.disableRevalidate) return doc
  safeRevalidateTag(CACHE_TAGS.BRANDS_LIST)
  safeRevalidateTag(CACHE_TAGS.PRODUCTS_LIST)
  safeRevalidatePath('/products')
  return doc
}

export const revalidatePageAfterChange: CollectionAfterChangeHook = ({
  doc,
  previousDoc,
  req: { context },
}) => {
  if (context?.disableRevalidate) return doc
  safeRevalidateTag(CACHE_TAGS.PAGES_LIST)
  if (doc?.slug) {
    safeRevalidateTag(CACHE_TAGS.page(doc.slug))
    safeRevalidatePath(doc.slug === 'about' ? '/about' : `/policies/${doc.slug}`)
  }
  if (previousDoc?.slug && previousDoc.slug !== doc?.slug) {
    safeRevalidateTag(CACHE_TAGS.page(previousDoc.slug))
    safeRevalidatePath(
      previousDoc.slug === 'about' ? '/about' : `/policies/${previousDoc.slug}`,
    )
  }
  return doc
}

export const revalidatePageAfterDelete: CollectionAfterDeleteHook = ({
  doc,
  req: { context },
}) => {
  if (context?.disableRevalidate) return doc
  safeRevalidateTag(CACHE_TAGS.PAGES_LIST)
  if (doc?.slug) {
    safeRevalidateTag(CACHE_TAGS.page(doc.slug))
    safeRevalidatePath(doc.slug === 'about' ? '/about' : `/policies/${doc.slug}`)
  }
  return doc
}

export const revalidateMediaAfterChange: CollectionAfterChangeHook = ({
  doc,
  req: { context },
}) => {
  if (context?.disableRevalidate) return doc
  safeRevalidateTag(CACHE_TAGS.MEDIA)
  safeRevalidateTag(CACHE_TAGS.PRODUCTS_LIST)
  safeRevalidateTag(CACHE_TAGS.CATEGORIES_LIST)
  safeRevalidateTag(CACHE_TAGS.COLLECTIONS_LIST)
  safeRevalidateTag(CACHE_TAGS.HOME_CONTENT)
  safeRevalidatePath('/')
  safeRevalidatePath('/products')
  return doc
}

export const revalidateMediaAfterDelete: CollectionAfterDeleteHook = ({
  doc,
  req: { context },
}) => {
  if (context?.disableRevalidate) return doc
  safeRevalidateTag(CACHE_TAGS.MEDIA)
  safeRevalidateTag(CACHE_TAGS.PRODUCTS_LIST)
  safeRevalidateTag(CACHE_TAGS.CATEGORIES_LIST)
  safeRevalidateTag(CACHE_TAGS.COLLECTIONS_LIST)
  safeRevalidateTag(CACHE_TAGS.HOME_CONTENT)
  safeRevalidatePath('/')
  safeRevalidatePath('/products')
  return doc
}

export const revalidateStoreSettingsAfterChange: GlobalAfterChangeHook = ({
  doc,
  req: { context },
}) => {
  if (context?.disableRevalidate) return doc
  safeRevalidateTag(CACHE_TAGS.STORE_SETTINGS)
  safeRevalidatePath('/')
  safeRevalidatePath('/products')
  safeRevalidatePath('/about')
  safeRevalidatePath('/contact')
  safeRevalidatePath('/faq')
  return doc
}

export const revalidateHomeContentAfterChange: GlobalAfterChangeHook = ({
  doc,
  req: { context },
}) => {
  if (context?.disableRevalidate) return doc
  safeRevalidateTag(CACHE_TAGS.HOME_CONTENT)
  safeRevalidatePath('/')
  safeRevalidatePath('/faq')
  return doc
}
