import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import { useMoney } from "@/lib/format"
import { locale, t } from "@/lib/i18n"
import { useCan, useSession } from "@/lib/session"
import { ChartAreaInteractive, type SalesDay } from "@/components/chart-area-interactive"
import { DashboardOrders } from "@/components/dashboard-orders"
import { EmptyState, ErrorState } from "@/components/common"
import { SectionCards, type Kpi } from "@/components/section-cards"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

/** GET api/dashboard/sales: store-local days, KPIs of the last period vs the one before, order counts by status. */
type Sales = {
  today: string
  periodDays: number
  days: SalesDay[]
  revenue: Kpi
  orders: Kpi
  customers: Kpi
  averageOrder: Kpi
  statusCounts: Record<string, number>
}

/** Home page: the shadcn/ui dashboard-01 layout (section cards, interactive area chart, tabbed table) on live store data. */
export default function DashboardPage() {
  const session = useSession()
  const money = useMoney()
  const canSeeDashboard = useCan()("dashboard.view")
  const sales = useQuery({ queryKey: ["dashboard", "sales"], queryFn: () => api<Sales>("/api/dashboard/sales"), enabled: canSeeDashboard })
  const mostViewed = useQuery({
    queryKey: ["most-viewed"],
    queryFn: () => api<{ entityId: number; name: string; slug: string; viewedCount: number }[]>("/api/activitylog/most-viewed-entities/Product"),
    enabled: canSeeDashboard,
  })
  const keywords = useQuery({ queryKey: ["search-keywords"], queryFn: () => api<{ keyword: string; count: number }[]>("/api/search/most-search-keywords"), enabled: canSeeDashboard })

  const periodDays = sales.data?.periodDays ?? 30
  const count = (value: number) => value.toLocaleString(locale)
  const note = t("Last {0} days, excluding canceled, refunded and failed-payment orders", [periodDays])

  if (!canSeeDashboard) {
    // Staff without the sales dashboard still land here after signing in.
    return (
      <EmptyState
        title={t("Hello, {0}", [session.fullName])}
        description={t("Your account cannot see sales figures. Use the menu on the left to open the pages you have access to.")}
      />
    )
  }

  return (
    <div className="@container/main flex flex-1 flex-col gap-4 md:gap-6">
      {sales.error ? <ErrorState error={sales.error} /> : null}
      <SectionCards
        periodDays={periodDays}
        cards={[
          { label: t("Revenue"), kpi: sales.data?.revenue, format: money, note },
          { label: t("Orders"), kpi: sales.data?.orders, format: count, note },
          { label: t("Ordering customers"), kpi: sales.data?.customers, format: count, note: t("Distinct customers who ordered in the last {0} days", [periodDays]) },
          { label: t("Average order value"), kpi: sales.data?.averageOrder, format: money, note: t("Revenue divided by orders, last {0} days", [periodDays]) },
        ]}
      />
      <ChartAreaInteractive days={sales.data?.days} today={sales.data?.today} formatMoney={money} />
      <DashboardOrders statusCounts={sales.data?.statusCounts} />

      {canSeeDashboard ? (
        <div className="grid gap-4 @3xl/main:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>{t("Most viewed products")}</CardTitle>
              <CardDescription>{t("By product page views in the store.")}</CardDescription>
            </CardHeader>
            <CardContent>
              {mostViewed.data?.length ? (
                <ol className="grid gap-1.5 text-sm">
                  {mostViewed.data.map((p) => (
                    <li key={p.entityId} className="flex justify-between gap-3">
                      <a className="hover:underline" href={`${session.storefrontUrl.replace(/\/$/, "")}/${p.slug}`} target="_blank" rel="noreferrer">
                        {p.name}
                      </a>
                      <span className="tabular-nums text-muted-foreground">{t("{0} views", [count(p.viewedCount)])}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-muted-foreground">{t("No views recorded yet.")}</p>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("Top search keywords")}</CardTitle>
              <CardDescription>{t("From the store's search box.")}</CardDescription>
            </CardHeader>
            <CardContent>
              {keywords.data?.length ? (
                <ol className="grid gap-1.5 text-sm">
                  {keywords.data.map((k) => (
                    <li key={k.keyword} className="flex justify-between gap-3">
                      <span>{k.keyword}</span>
                      <span className="tabular-nums text-muted-foreground">{t("{0} times", [count(k.count)])}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-muted-foreground">{t("No searches yet.")}</p>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  )
}
