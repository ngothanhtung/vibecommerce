import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckIcon, StarIcon, XIcon } from "lucide-react"
import { useSearchParams } from "react-router"
import { toast } from "sonner"
import { api, fetchGrid } from "@/lib/api"
import { formatDate } from "@/lib/format"
import { StatusDot } from "@/components/status"
import { REVIEW_STATUS } from "@/lib/labels"
import { DataTable, useUrlSort } from "@/components/data-table"
import { EmptyState, ErrorState, PageHeader } from "@/components/common"
import { FilterBar, SearchInput } from "@/components/data-filter"
import { useUrlFilters, type FilterDef } from "@/lib/filters"
import { Button } from "@/components/ui/button"
import { usePageSize } from "@/lib/ui-store"
import { t } from "@/lib/i18n"

type ReviewRow = {
  id: number
  reviewerName: string
  rating: number
  title: string
  comment: string
  entityName: string
  entitySlug: string
  status: string
  createdOn: string
}

function Stars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={t("{0} out of 5 stars", [rating])}>
      {Array.from({ length: 5 }).map((_, i) => (
        <StarIcon key={i} aria-hidden className={i < rating ? "size-3.5 fill-amber-400 text-amber-400" : "size-3.5 text-border"} />
      ))}
    </span>
  )
}

/** Filters of the review list (server-side, see ModerationGridFilter). */
const REVIEW_FILTERS: FilterDef[] = [
  {
    key: "status",
    field: "Statuses",
    label: t("Status"),
    type: "multi",
    numeric: true,
    options: Object.values(REVIEW_STATUS).map((s) => ({ value: String(s.id), label: s.label })),
  },
  {
    key: "rating",
    field: "Ratings",
    label: t("Rating"),
    type: "multi",
    numeric: true,
    options: [5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: t("{0} stars", [n]) })),
  },
  { key: "created", field: "Created", label: t("Submitted"), type: "date" },
]

export default function ReviewsPage() {
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()
  const page = Number(params.get("page") ?? 1)
  const q = params.get("q") ?? ""
  const filters = useUrlFilters(REVIEW_FILTERS)

  const [sort, setSort] = useUrlSort({ predicate: "CreatedOn", reverse: true })
  const pageSize = usePageSize()

  const query = useQuery({
    queryKey: ["reviews", page, pageSize, sort, q, filters.search],
    queryFn: () =>
      fetchGrid<ReviewRow>("/api/reviews/grid", {
        page,
        pageSize,
        search: { Search: q || undefined, ...filters.search },
        sort,
      }),
    placeholderData: keepPreviousData,
  })

  const change = useMutation({
    mutationFn: ({ review, statusId }: { review: ReviewRow; statusId: number }) =>
      api(`/api/reviews/change-status/${review.id}`, { method: "POST", json: statusId }),
    onSuccess: (_, { statusId }) => {
      toast.success(statusId === REVIEW_STATUS.Approved.id ? t("Review approved") : t("Review rejected"))
      queryClient.invalidateQueries({ queryKey: ["reviews"] })
      queryClient.invalidateQueries({ queryKey: ["count"] })
    },
  })

  const setPage = (next: number) => {
    const merged = new URLSearchParams(params)
    if (next === 1) merged.delete("page")
    else merged.set("page", String(next))
    setParams(merged)
  }

  return (
    <>
      <PageHeader title={t("Reviews")} description={t("Reviews appear in the store only after approval.")} />
      <div className="mb-4">
        <FilterBar defs={REVIEW_FILTERS} filters={filters}>
          <SearchInput
            label={t("Search by author or product")}
            placeholder={t("Author or product…")}
            value={q}
            onChange={(value) => {
              const merged = new URLSearchParams(params)
              if (value) merged.set("q", value)
              else merged.delete("q")
              merged.delete("page")
              setParams(merged)
            }}
          />
        </FilterBar>
      </div>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("Review list")}
          sort={sort}
          onSortChange={setSort}
          rows={query.data?.items}
          isLoading={query.isLoading}
          getRowKey={(r) => r.id}
          page={page}
          pageCount={query.data?.numberOfPages ?? 1}
          total={query.data?.totalRecord}
          onPageChange={setPage}
          empty={<EmptyState title={q || Object.keys(filters.values).length ? t("No reviews match the filters") : t("No reviews yet")} />}
          columns={[
            {
              key: "review", sortKey: "Rating",
              header: t("Reviews"),
              className: "max-w-md whitespace-normal",
              cell: (r) => (
                <div className="grid gap-1">
                  <Stars rating={r.rating} />
                  <span className="font-medium">{r.title}</span>
                  <span className="text-sm text-muted-foreground">{r.comment}</span>
                </div>
              ),
            },
            {
              key: "product", sortKey: "EntityName",
              header: t("Products"),
              className: "whitespace-normal",
              cell: (r) => (
                <a href={`/${r.entitySlug}`} target="_blank" rel="noreferrer" className="hover:text-primary hover:underline">
                  {r.entityName}
                </a>
              ),
            },
            {
              key: "by", sortKey: "ReviewerName",
              header: t("Author"),
              cell: (r) => (
                <div className="grid">
                  <span>{r.reviewerName}</span>
                  <span className="text-xs text-muted-foreground">{formatDate(r.createdOn)}</span>
                </div>
              ),
            },
            { key: "status", sortKey: "Status", header: t("Status"), cell: (r) => <StatusDot tone={REVIEW_STATUS[r.status]?.tone ?? "grey"}>{REVIEW_STATUS[r.status]?.label ?? r.status}</StatusDot> },
            {
              key: "actions",
              header: <span className="sr-only">{t("Actions")}</span>,
              className: "text-right",
              cell: (r) => (
                <div className="flex justify-end gap-1">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={r.status === "Approved" || change.isPending}
                    onClick={() => change.mutate({ review: r, statusId: REVIEW_STATUS.Approved.id })}
                  >
                    <CheckIcon aria-hidden /> {t("Approve")}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                    disabled={r.status === "NotApproved" || change.isPending}
                    onClick={() => change.mutate({ review: r, statusId: REVIEW_STATUS.NotApproved.id })}
                  >
                    <XIcon aria-hidden /> {t("Reject")}
                  </Button>
                </div>
              ),
            },
          ]}
        />
      )}
    </>
  )
}
