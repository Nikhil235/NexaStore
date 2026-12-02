export default function DashboardLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="flex flex-col gap-3 border-b border-hairline pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <div className="h-3 w-28 rounded bg-stone-soft" />
          <div className="h-9 w-64 rounded bg-stone-soft" />
          <div className="h-4 w-96 max-w-full rounded bg-stone-soft" />
        </div>
        <div className="h-9 w-28 rounded-xl bg-stone-soft" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-32 rounded-2xl border border-hairline bg-surface p-5">
            <div className="h-3 w-24 rounded bg-stone-soft" />
            <div className="mt-4 h-8 w-32 rounded bg-stone-soft" />
            <div className="mt-3 h-3 w-40 rounded bg-stone-soft" />
          </div>
        ))}
      </div>

      <div className="h-72 rounded-2xl border border-hairline bg-surface" />
    </div>
  )
}
