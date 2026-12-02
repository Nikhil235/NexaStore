'use client'

import { useEffect, useState } from 'react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { formatINR } from '@/lib/commerce/pricing'
import { formatStatusLabel } from '@/components/dashboard/ui/status-badge'

const CHART_COLORS = ['#9a5524', '#1e6b45', '#3b82f6', '#8b5cf6', '#f59e0b', '#64748b']

export function OverviewCharts({
  canViewFinancials,
  revenueTrend,
  paymentMix,
  statusBreakdown,
}: {
  canViewFinancials: boolean
  revenueTrend: Array<{ date: string; revenue: number; orders: number }>
  paymentMix: Array<{ method: string; count: number; revenue: number }>
  statusBreakdown: Array<{ status: string; count: number; revenue: number | null }>
}) {
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const statusData = statusBreakdown.map((s) => ({
    ...s,
    label: formatStatusLabel(s.status),
  }))

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      {canViewFinancials && (
        <div className="min-w-0 rounded-2xl border border-hairline bg-surface p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-2xl text-ink">14-Day Revenue Trend</h2>
              <p className="text-xs text-muted">Confirmed & valid orders (INR)</p>
            </div>
            <span className="rounded-full border border-hairline bg-canvas px-2.5 py-1 font-mono text-[10px] text-muted uppercase">
              Daily
            </span>
          </div>

          <div className="h-[260px] w-full min-w-0">
            {mounted ? (
              <ResponsiveContainer width="100%" height={260}>
                <AreaChart data={revenueTrend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="nxRevenueGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#9a5524" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="#9a5524" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'var(--ink-secondary)' }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: 'var(--ink-secondary)' }}
                    tickFormatter={(v) => `₹${Math.round(Number(v) / 1000)}k`}
                    width={56}
                  />
                  <Tooltip
                    formatter={(val, name) =>
                      name === 'revenue'
                        ? [formatINR(Number(val ?? 0)), 'Revenue']
                        : [String(val ?? 0), 'Orders']
                    }
                    contentStyle={{
                      backgroundColor: 'var(--surface-elevated)',
                      borderColor: 'var(--border-hairline)',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="#9a5524"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#nxRevenueGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full animate-pulse rounded-xl bg-stone-soft" />
            )}
          </div>
        </div>
      )}

      {canViewFinancials ? (
        <div className="min-w-0 rounded-2xl border border-hairline bg-surface p-5">
          <div className="mb-4">
            <h2 className="font-display text-2xl text-ink">Payment Mix</h2>
            <p className="text-xs text-muted">Share by order count & value</p>
          </div>
          {paymentMix.length === 0 ? (
            <div className="flex h-[260px] items-center justify-center text-xs text-muted">
              No completed orders yet.
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="h-[190px] w-full min-w-0">
                {mounted ? (
                  <ResponsiveContainer width="100%" height={190}>
                    <PieChart>
                      <Pie
                        data={paymentMix}
                        dataKey="revenue"
                        nameKey="method"
                        cx="50%"
                        cy="50%"
                        innerRadius={48}
                        outerRadius={76}
                        paddingAngle={3}
                      >
                        {paymentMix.map((entry, idx) => (
                          <Cell
                            key={entry.method}
                            fill={CHART_COLORS[idx % CHART_COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val) => [formatINR(Number(val ?? 0)), 'Revenue']}
                        contentStyle={{
                          backgroundColor: 'var(--surface-elevated)',
                          borderColor: 'var(--border-hairline)',
                          borderRadius: '12px',
                          fontSize: '12px',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full w-full animate-pulse rounded-xl bg-stone-soft" />
                )}
              </div>
              <div className="space-y-1.5">
                {paymentMix.map((item, idx) => (
                  <div key={item.method} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-ink">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                      />
                      <span className="font-mono">{item.method}</span>
                      <span className="text-muted">({item.count})</span>
                    </span>
                    <span className="font-mono font-medium tabular-nums text-ink">
                      {formatINR(item.revenue)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : null}

      <div
        className={`min-w-0 rounded-2xl border border-hairline bg-surface p-5 ${
          canViewFinancials ? 'lg:col-span-3' : 'lg:col-span-3'
        }`}
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="font-display text-2xl text-ink">Order Status Pipeline</h2>
            <p className="text-xs text-muted">Distribution across lifecycle stages</p>
          </div>
        </div>
        {statusData.length === 0 ? (
          <div className="flex h-[200px] items-center justify-center text-xs text-muted">
            No orders recorded yet.
          </div>
        ) : (
          <div className="h-[220px] w-full min-w-0">
            {mounted ? (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={statusData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--ink-secondary)' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--ink-secondary)' }} width={36} />
                  <Tooltip
                    formatter={(val) => [String(val ?? 0), 'Orders']}
                    contentStyle={{
                      backgroundColor: 'var(--surface-elevated)',
                      borderColor: 'var(--border-hairline)',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" fill="#1e6b45" radius={[8, 8, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full animate-pulse rounded-xl bg-stone-soft" />
            )}
          </div>
        )}
      </div>
    </div>
  )
}
