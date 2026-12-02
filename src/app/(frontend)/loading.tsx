export default function StorefrontLoading() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="h-10 w-64 animate-pulse rounded-lg bg-stone-soft" />
      <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, idx) => (
          <div key={idx} className="space-y-3">
            <div className="aspect-square w-full animate-pulse rounded-2xl bg-stone-soft" />
            <div className="h-4 w-3/4 animate-pulse rounded bg-stone-soft" />
            <div className="h-4 w-1/3 animate-pulse rounded bg-stone-soft" />
          </div>
        ))}
      </div>
    </div>
  )
}
