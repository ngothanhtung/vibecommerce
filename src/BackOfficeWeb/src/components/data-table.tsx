import {
  createSortedRowModel,
  rowPaginationFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type ColumnDef,
  type PaginationState,
  type RowData,
  type SortFn,
  type SortingState,
} from "@tanstack/react-table"
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon, ChevronLeftIcon, ChevronRightIcon, ChevronsLeftIcon, ChevronsRightIcon, XIcon } from "lucide-react"
import { useCallback, useMemo, useState, type ReactNode } from "react"
import { useNavigate, useSearchParams } from "react-router"
import { SelectInput } from "@/components/common"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { PAGE_SIZES, useUiStore } from "@/lib/ui-store"
import { locale, t } from "@/lib/i18n"

/**
 * Every grid in the back office goes through this component, built on TanStack Table v9.
 * Data comes from TanStack Query (one page of a SmartTable endpoint), so pagination and sorting are
 * "manual": the table owns the state shape and the UI, the server does the work.
 * Sorting picks its owner from the props:
 * - server: pass `sort` + `onSortChange`; columns with `sortKey` (a property path of the entity the
 *   endpoint queries, e.g. "Name", "Customer.FullName") get a sort button.
 * - client: no `onSortChange`; columns with `sortValue` are sorted in the browser by TanStack's
 *   sorted row model. Use it only when `rows` is the whole list (no server paging).
 * Every table starts with a narrow "#" column (row number across pages). Rows per page is a
 * per-browser preference (ui-store `pageSize`); list queries read it with usePageSize().
 */

const features = tableFeatures({ rowPaginationFeature, rowSortingFeature, sortedRowModel: createSortedRowModel() })
type Features = typeof features

export type Column<T> = {
  key: string
  header: ReactNode
  cell: (row: T) => ReactNode
  className?: string
  /** Server sort field (SmartTable predicate, e.g. "Name" or "Product.Name"); used when the table has onSortChange. */
  sortKey?: string
  /** Value to sort by in the browser; used when the table has no onSortChange (whole list loaded). */
  sortValue?: (row: T) => SortPrimitive
}

type SortPrimitive = string | number | boolean | Date | null | undefined

const collator = new Intl.Collator("vi", { numeric: true, sensitivity: "base" })

function toComparable(value: unknown) {
  if (value instanceof Date) return value.getTime()
  if (typeof value === "boolean") return Number(value)
  return value as string | number
}

/** Ascending comparison (TanStack reverses it for desc): Vietnamese-aware for text, numeric otherwise. */
const compareValues: SortFn<Features, RowData> = (rowA, rowB, columnId) => {
  const a = toComparable(rowA.getValue(columnId))
  const b = toComparable(rowB.getValue(columnId))
  if (typeof a === "string" && typeof b === "string") return collator.compare(a, b)
  return a < b ? -1 : a > b ? 1 : 0
}

export type SortValue = { predicate: string; reverse: boolean }

const emptyRows: never[] = []

/**
 * Calls the render function in place. FlexRender would mount it as a component: the column list is a new one on every
 * render, so each of them would rebuild every cell and a checkbox or link in it would lose the keyboard focus.
 */
const renderDef = <C,>(def: unknown, context: C): ReactNode => (typeof def === "function" ? (def as (context: C) => ReactNode)(context) : (def as ReactNode))

/** Rows picked with the checkboxes of a DataTable, by key. They stay picked on other pages of the same list. */
export type RowSelection<T> = {
  selected: ReadonlyMap<string | number, T>
  setSelected: (next: ReadonlyMap<string | number, T>) => void
  /** Name of a row for its checkbox. */
  rowLabel: (row: T) => string
}

const nothing: ReadonlyMap<string | number, never> = new Map<string | number, never>()

/** Selection state of a list; `scope` = what is listed (search, filters): another list starts with nothing picked. */
export function useRowSelection<T>(scope: unknown, rowLabel: (row: T) => string): RowSelection<T> {
  const key = JSON.stringify(scope)
  const [state, setState] = useState<{ key: string; selected: ReadonlyMap<string | number, T> }>({ key, selected: nothing })
  const setSelected = useCallback((selected: ReadonlyMap<string | number, T>) => setState({ key, selected }), [key])
  return { selected: state.key === key ? state.selected : nothing, setSelected, rowLabel }
}

/** Bar over the bottom of the page while rows are picked: how many, what can be done with them, and "clear". */
export function SelectionBar<T>({ selection, children }: { selection: RowSelection<T>; children: ReactNode }) {
  const count = selection.selected.size
  if (!count) return null
  return (
    <div className="pointer-events-none sticky bottom-4 z-20 mt-4 flex justify-center">
      <div
        role="toolbar"
        aria-label={t("Actions for the selected rows")}
        className="pointer-events-auto flex max-w-full flex-wrap items-center gap-2 rounded-lg border bg-popover p-2 pl-4 text-sm text-popover-foreground shadow-lg"
      >
        <span className="mr-2 font-medium whitespace-nowrap tabular-nums" role="status">
          {t("{0} selected", [count.toLocaleString(locale)])}
        </span>
        {children}
        <Button variant="ghost" size="icon-sm" aria-label={t("Clear selection")} onClick={() => selection.setSelected(nothing)}>
          <XIcon />
        </Button>
      </div>
    </div>
  )
}

const SELECT_COLUMN = "_select"
const INDEX_COLUMN = "_index"
const indexClass = "w-px text-right tabular-nums text-muted-foreground"

export function DataTable<T extends RowData>({
  columns,
  rows,
  getRowKey,
  isLoading,
  empty,
  page,
  pageCount,
  total,
  pageSize: pageSizeProp,
  onPageChange,
  sort,
  onSortChange,
  caption,
  rowHref,
  onRowClick,
  selection,
}: {
  columns: Column<T>[]
  rows: T[] | undefined
  getRowKey: (row: T) => string | number
  isLoading?: boolean
  empty: ReactNode
  /** 1-based page number. Paging UI shows when page, pageCount and onPageChange are set. */
  page?: number
  pageCount?: number
  total?: number
  /** Defaults to the rows-per-page preference. */
  pageSize?: number
  onPageChange?: (page: number) => void
  sort?: SortValue
  onSortChange?: (sort: SortValue | undefined) => void
  caption: string
  /**
   * Detail page of a row (Medusa style: the whole row opens it). Clicks on links, buttons, checkboxes and menus
   * inside the row keep their own behaviour; Ctrl/⌘-click opens a new tab. Keep a link in the row for keyboards.
   */
  rowHref?: (row: T) => string | undefined
  /** Pickers: the whole row picks it. Keep a button in the row for keyboards. */
  onRowClick?: (row: T) => void
  /** Checkbox column for actions on several rows, see useRowSelection and SelectionBar. */
  selection?: RowSelection<T>
}) {
  const navigate = useNavigate()
  const storePageSize = useUiStore((state) => state.pageSize)
  const setStorePageSize = useUiStore((state) => state.setPageSize)
  const pageSize = pageSizeProp ?? storePageSize

  // Row number of the first row on this page (the "#" column keeps counting across pages).
  const firstRow = Math.max((page ?? 1) - 1, 0) * pageSize + 1

  const serverSort = Boolean(onSortChange)
  const [clientSorting, setClientSorting] = useState<SortingState>([])

  const picked = selection?.selected.size ?? 0
  const pagePicked = selection && rows ? rows.filter((row) => selection.selected.has(getRowKey(row))).length : 0
  const pick = (targets: T[], on: boolean) => {
    const next = new Map(selection!.selected)
    for (const row of targets) {
      if (on) next.set(getRowKey(row), row)
      else next.delete(getRowKey(row))
    }
    selection!.setSelected(next)
  }

  const columnDefs = useMemo<ColumnDef<Features, T>[]>(
    () => [
      ...(selection
        ? [
            {
              id: SELECT_COLUMN,
              header: () => (
                <Checkbox
                  aria-label={t("Select every row on this page")}
                  checked={!!rows?.length && pagePicked === rows.length}
                  indeterminate={pagePicked > 0 && pagePicked < (rows?.length ?? 0)}
                  onCheckedChange={(on) => pick(rows ?? [], on)}
                />
              ),
              cell: ({ row }) => (
                <Checkbox
                  aria-label={t("Choose {0}", [selection.rowLabel(row.original)])}
                  checked={selection.selected.has(getRowKey(row.original))}
                  onCheckedChange={(on) => pick([row.original], on)}
                />
              ),
              enableSorting: false,
              meta: { className: "w-px pl-4" },
            } satisfies ColumnDef<Features, T>,
          ]
        : []),
      {
        id: INDEX_COLUMN,
        header: () => "#",
        cell: ({ row }) => firstRow + row.index,
        enableSorting: false,
        meta: { className: indexClass },
      },
      ...columns.map((column): ColumnDef<Features, T> => {
        const base = {
          header: () => column.header,
          cell: ({ row }: { row: { original: T } }) => column.cell(row.original),
          meta: { className: column.className },
        }
        if (serverSort) {
          return {
            ...base,
            id: column.sortKey ?? column.key,
            // Sorting needs an accessor; the value itself is unused because sorting happens on the server.
            accessorFn: (row: T) => getRowKey(row),
            enableSorting: Boolean(column.sortKey),
            sortDescFirst: false,
          }
        }
        const sortValue = column.sortValue
        return {
          ...base,
          id: column.key,
          // null/undefined both sort last whatever the direction.
          accessorFn: (row: T) => sortValue?.(row) ?? undefined,
          enableSorting: Boolean(sortValue),
          sortFn: compareValues as SortFn<Features, T>,
          sortUndefined: "last",
        }
      }),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [columns, serverSort, firstRow, selection?.selected, picked, pagePicked, rows]
  )

  const pagination: PaginationState = { pageIndex: Math.max((page ?? 1) - 1, 0), pageSize }
  const sorting: SortingState = serverSort ? (sort ? [{ id: sort.predicate, desc: sort.reverse }] : []) : clientSorting

  const table = useTable({
    features,
    columns: columnDefs,
    data: rows ?? (emptyRows as T[]),
    getRowId: (row) => String(getRowKey(row)),
    manualPagination: true,
    manualSorting: serverSort,
    // Server lists always have an order (the endpoint's default), so a header toggles asc <-> desc.
    enableSortingRemoval: !serverSort,
    rowCount: total,
    pageCount: pageCount,
    state: { pagination, sorting },
    onPaginationChange: (updater) => {
      const next = typeof updater === "function" ? updater(pagination) : updater
      // setPageSize keeps the first visible row on screen by moving pageIndex as well.
      if (next.pageSize !== pagination.pageSize) setStorePageSize(next.pageSize)
      onPageChange?.(next.pageIndex + 1)
    },
    onSortingChange: (updater) => {
      const next = typeof updater === "function" ? updater(sorting) : updater
      if (!serverSort) return setClientSorting(next)
      onSortChange?.(next[0] ? { predicate: next[0].id, reverse: next[0].desc } : undefined)
    },
  })

  const showSkeleton = isLoading && !rows
  const visibleColumns = table.getAllLeafColumns()

  const metaClass = (meta: unknown) => (meta as { className?: string } | undefined)?.className

  // Markup follows the shadcn/ui data-table example (bordered table, ghost sort buttons, outline pager).
  return (
    <div>
      <div className="overflow-hidden rounded-md border">
        <Table aria-label={caption}>
          <TableHeader>
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id}>
                {group.headers.map((header) => {
                  const sortState = header.column.getIsSorted()
                  return (
                    <TableHead
                      key={header.id}
                      className={metaClass(header.column.columnDef.meta)}
                      aria-sort={sortState === "asc" ? "ascending" : sortState === "desc" ? "descending" : undefined}
                    >
                      {header.isPlaceholder ? null : header.column.getCanSort() ? (
                        <Button variant="ghost" onClick={header.column.getToggleSortingHandler()}>
                          {renderDef(header.column.columnDef.header, header.getContext())}
                          {sortState === "asc" ? <ArrowUpIcon /> : sortState === "desc" ? <ArrowDownIcon /> : <ArrowUpDownIcon />}
                        </Button>
                      ) : (
                        renderDef(header.column.columnDef.header, header.getContext())
                      )}
                    </TableHead>
                  )
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {showSkeleton
              ? Array.from({ length: 6 }).map((_, index) => (
                  <TableRow key={index}>
                    {visibleColumns.map((column) => (
                      <TableCell key={column.id}>
                        <Skeleton className="h-4 w-full max-w-40" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              : table.getRowModel().rows.map((row) => {
                  const href = rowHref?.(row.original)
                  return (
                  <TableRow
                    key={row.id}
                    className={href || onRowClick ? "cursor-pointer" : undefined}
                    onClick={
                      href || onRowClick
                        ? (event) => {
                            if ((event.target as HTMLElement).closest("a, button, input, label, select, textarea, [role=checkbox], [role=menuitem]")) return
                            if (!href) onRowClick?.(row.original)
                            else if (event.metaKey || event.ctrlKey) window.open(href, "_blank")
                            else navigate(href)
                          }
                        : undefined
                    }
                  >
                    {row.getAllCells().map((cell) => (
                      <TableCell key={cell.id} className={metaClass(cell.column.columnDef.meta)}>
                        {renderDef(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                  )
                })}
            {!isLoading && rows && rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={visibleColumns.length}>{empty}</TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </div>

      {page && pageCount !== undefined && onPageChange ? (
        // Pager from the shadcn/ui data-table example (rows per page, page x of y, first/previous/next/last).
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-2 py-4">
          <div className="flex-1 text-sm whitespace-nowrap text-muted-foreground">
            {total ? t("{0}–{1} of {2} records", [(pagination.pageIndex * pageSize + 1).toLocaleString(locale), Math.min((pagination.pageIndex + 1) * pageSize, total).toLocaleString(locale), total.toLocaleString(locale)]) : total === 0 ? t("0 records") : null}
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 lg:gap-x-8">
            <div className="flex items-center gap-2">
              <p className="text-sm font-medium whitespace-nowrap">{t("Rows per page")}</p>
              <SelectInput
                size="sm"
                className="w-20"
                aria-label={t("Rows per page")}
                value={pageSize}
                onValueChange={(value) => table.setPageSize(Number(value))}
                options={PAGE_SIZES.map((size) => ({ value: size, label: size }))}
              />
            </div>
            <div className="flex min-w-24 items-center justify-center text-sm font-medium whitespace-nowrap">
              {t("Page {0} of {1}", [page, Math.max(pageCount, 1)])}
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon-sm" className="hidden lg:flex" disabled={!table.getCanPreviousPage()} onClick={() => table.firstPage()}>
                <span className="sr-only">{t("First page")}</span>
                <ChevronsLeftIcon />
              </Button>
              <Button variant="outline" size="icon-sm" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}>
                <span className="sr-only">{t("Previous page")}</span>
                <ChevronLeftIcon />
              </Button>
              <Button variant="outline" size="icon-sm" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>
                <span className="sr-only">{t("Next page")}</span>
                <ChevronRightIcon />
              </Button>
              <Button variant="outline" size="icon-sm" className="hidden lg:flex" disabled={!table.getCanNextPage()} onClick={() => table.lastPage()}>
                <span className="sr-only">{t("Last page")}</span>
                <ChevronsRightIcon />
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

/** "Name:asc" / "CreatedOn:desc" in the URL <-> SmartTable sort. */
export function parseSort(value: string | null, fallback: SortValue): SortValue
export function parseSort(value: string | null, fallback?: SortValue): SortValue | undefined
export function parseSort(value: string | null, fallback?: SortValue): SortValue | undefined {
  if (!value) return fallback
  const [predicate, direction] = value.split(":")
  return predicate ? { predicate, reverse: direction === "desc" } : fallback
}

export function formatSort(sort: SortValue | undefined): string | undefined {
  return sort ? `${sort.predicate}:${sort.reverse ? "desc" : "asc"}` : undefined
}

/**
 * Server sort kept in the URL (?sort=Name:asc), for list pages. Changing it drops ?page (back to
 * page 1); pages that keep the page number in React state pass `onChange` to reset it.
 */
export function useUrlSort(fallback?: SortValue, onChange?: () => void): [SortValue | undefined, (next: SortValue | undefined) => void] {
  const [params, setParams] = useSearchParams()
  const sort = parseSort(params.get("sort"), fallback)
  const setSort = useCallback(
    (next: SortValue | undefined) => {
      setParams((current) => {
        const merged = new URLSearchParams(current)
        const value = formatSort(next)
        if (value) merged.set("sort", value)
        else merged.delete("sort")
        merged.delete("page")
        return merged
      })
      onChange?.()
    },
    [setParams, onChange]
  )
  return [sort, setSort]
}
