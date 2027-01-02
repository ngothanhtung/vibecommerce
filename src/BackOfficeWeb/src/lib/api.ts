import { t, translateMessage } from "@/lib/i18n"
// Thin client for the VibeCommerce JSON APIs.
// - Cookie auth: the frontend proxy keeps API requests same-origin, so the
//   .Vibe.BackOffice cookie travels automatically.
// - Antiforgery: the host issues the XSRF-TOKEN cookie (GET /api/account/antiforgery and on sign-in);
//   API calls must echo it in X-XSRF-Token.
// - 401: the session expired, send the user to /login and back.

export class ApiError extends Error {
  status: number
  fieldErrors: Record<string, string[]>
  /** Machine-readable reason some answers carry (`{ error, code }`), e.g. "two-factor-required". */
  code?: string

  constructor(message: string, status: number, fieldErrors: Record<string, string[]> = {}, code?: string) {
    super(message)
    this.status = status
    this.fieldErrors = fieldErrors
    this.code = code
  }
}

export function readCookie(name: string): string | undefined {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`))
  return match ? decodeURIComponent(match.split("=").slice(1).join("=")) : undefined
}

/** 403 code: the store requires two-step sign-in and this staff member has not turned it on yet. */
export const TWO_FACTOR_REQUIRED = "two-factor-required"

export function loginUrl() {
  return `/login?returnUrl=${encodeURIComponent(location.pathname + location.search)}`
}

const UNREACHABLE = "server-unreachable"

const unreachable = (status: number) => new ApiError(t("Can't reach the server. Try again in a few minutes."), status, {}, UNREACHABLE)

/** The API did not answer at all: it is starting, stopped, or the network is down. */
export const isUnreachable = (error: unknown) => error instanceof ApiError && error.code === UNREACHABLE

/** fetch() whose network failures are ApiErrors with a readable message (cancelled requests stay as they are). */
async function send(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(path, init)
  } catch (error) {
    throw error instanceof TypeError ? unreachable(0) : error
  }
}

type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "DELETE"
  json?: unknown
  form?: FormData
  signal?: AbortSignal
  /** "redirect" (default) sends the user to /login on 401; "throw" lets the caller handle it. */
  on401?: "redirect" | "throw"
}

async function parseError(res: Response): Promise<ApiError> {
  let body: unknown = undefined
  const text = await res.text()
  try {
    body = text ? JSON.parse(text) : undefined
  } catch {
    body = text
  }

  // Answered by the proxy in front of the API (Vite, Caddy), not by the API, whose own errors are JSON.
  if ([502, 503, 504].includes(res.status) && !(body && typeof body === "object")) return unreachable(res.status)

  const code = body && typeof body === "object" ? ((body as Record<string, unknown>).code as string | undefined) : undefined
  if (res.status === 403) {
    if (code === TWO_FACTOR_REQUIRED) return new ApiError(t("The store requires two-step sign-in before you can use the back office."), 403, {}, code)
    return new ApiError(t("Your account is not allowed to do this."), 403, {}, code)
  }

  if (body && typeof body === "object") {
    const record = body as Record<string, unknown>
    // ProblemDetails / ModelState: { errors: { Field: ["msg"] } } or { Field: ["msg"] }
    const errors = (record.errors as Record<string, string[]>) ?? record
    const fieldErrors: Record<string, string[]> = {}
    for (const [key, value] of Object.entries(errors)) {
      if (Array.isArray(value) && value.every((v) => typeof v === "string")) {
        fieldErrors[key] = value as string[]
      }
    }
    const single = (record.error ?? record.Error ?? record.message) as string | undefined
    const firstField = Object.values(fieldErrors)[0]?.[0]
    // The server writes its messages in English, the keys of the admin's translations.
    const own = single ?? firstField
    const message = (own ? translateMessage(own) : undefined) ?? (record.title as string | undefined) ?? t("Request failed ({0}).", [res.status])
    return new ApiError(message, res.status, fieldErrors, code)
  }

  return new ApiError(typeof body === "string" && body.length < 200 && body ? body : t("Request failed ({0}).", [res.status]), res.status)
}

export async function api<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" }
  const token = readCookie("XSRF-TOKEN")
  if (token) headers["X-XSRF-Token"] = token

  let body: BodyInit | undefined
  if (options.form) {
    body = options.form
  } else if (options.json !== undefined) {
    headers["Content-Type"] = "application/json"
    body = JSON.stringify(options.json)
  }

  const res = await send(path.startsWith("/") ? path : `/${path}`, {
    method: options.method ?? (body ? "POST" : "GET"),
    headers,
    body,
    credentials: "same-origin",
    signal: options.signal,
    redirect: "manual",
  })

  if (res.status === 401 && options.on401 !== "throw") {
    window.location.assign(loginUrl())
    throw new ApiError(t("Your session has expired."), 401)
  }

  if (!res.ok) {
    const error = await parseError(res)
    if (error.code === TWO_FACTOR_REQUIRED && !location.pathname.startsWith("/account/security")) {
      window.location.assign("/account/security?required=1")
    }
    throw error
  }

  const contentType = res.headers.get("content-type") ?? ""
  if (res.status === 204 || !contentType) return undefined as T
  if (contentType.includes("application/json")) return (await res.json()) as T
  return (await res.text()) as T
}

/**
 * Serialises an object into multipart form data using the bracket notation that ASP.NET Core
 * model binding (and the legacy ng-file-upload client) understand: product[categoryIds][0]=3.
 * null/undefined are skipped, booleans become "true"/"false", Files are appended as files.
 */
export function toFormData(value: Record<string, unknown>, form = new FormData(), prefix = ""): FormData {
  for (const [key, raw] of Object.entries(value)) {
    const name = prefix ? `${prefix}[${key}]` : key
    appendValue(form, name, raw)
  }
  return form
}

function appendValue(form: FormData, name: string, raw: unknown) {
  if (raw === null || raw === undefined) return
  if (raw instanceof File || raw instanceof Blob) {
    form.append(name, raw)
  } else if (Array.isArray(raw)) {
    raw.forEach((item, index) => appendValue(form, `${name}[${index}]`, item))
  } else if (raw instanceof Date) {
    form.append(name, raw.toISOString())
  } else if (typeof raw === "object") {
    toFormData(raw as Record<string, unknown>, form, name)
  } else {
    form.append(name, String(raw))
  }
}

export type GridResult<T> = { items: T[]; totalRecord: number; numberOfPages: number }

export type GridQuery = {
  page: number
  pageSize: number
  search?: Record<string, unknown>
  sort?: { predicate: string; reverse: boolean }
}

/** Calls a SmartTable grid endpoint (POST {pagination, search, sort}). */
export function fetchGrid<T>(path: string, q: GridQuery) {
  const predicateObject = Object.fromEntries(
    Object.entries(q.search ?? {}).filter(([, v]) => v !== "" && v !== undefined && v !== null)
  )
  return api<GridResult<T>>(path, {
    method: "POST",
    json: {
      pagination: { start: (q.page - 1) * q.pageSize, number: q.pageSize },
      search: { predicateObject },
      sort: q.sort ?? {},
    },
  })
}

/** POSTs JSON and saves the response (CSV exports) as a file download. */
export async function download(path: string, json: unknown, fallbackName: string) {
  const token = readCookie("XSRF-TOKEN")
  const res = await send(path, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(token ? { "X-XSRF-Token": token } : {}) },
    body: JSON.stringify(json),
  })
  if (!res.ok) throw await parseError(res)
  const disposition = res.headers.get("content-disposition") ?? ""
  const name = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)?.[1] ?? fallbackName
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement("a")
  a.href = url
  a.download = decodeURIComponent(name)
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
