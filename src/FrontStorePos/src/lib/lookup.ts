import { create } from "zustand"
import { toast } from "sonner"
import { onlineManager } from "@tanstack/react-query"
import { get } from "@/lib/api"
import { cart } from "@/lib/cart"
import { findByCode, rememberProduct } from "@/lib/catalog"
import type { CatalogItem } from "@/lib/db"
import { t } from "@/lib/i18n"
import { ApiProblem, errorMessage } from "@/lib/problem"
import { beepError, beepOk } from "@/lib/sound"

/** Variants offered after scanning the code of a product that has some (`products/lookup` → `variants`). */
export const useVariantPicker = create<{ variants: CatalogItem[] | null }>(() => ({ variants: null }))

type LookupResult = { item: CatalogItem | null; variants: CatalogItem[] }

/**
 * A scanned or typed code: the catalog on this computer first (instant, works offline), then the server, which also
 * knows products added since the last sync. Adding the same code again raises the quantity.
 */
export async function addByCode(code: string): Promise<boolean> {
  const trimmed = code.trim()
  if (!trimmed) return false
  // A failing local read (IndexedDB error) falls through to the server instead of dropping the scan silently.
  const local = await findByCode(trimmed).catch(() => undefined)
  if (local) {
    cart.add(local)
    beepOk()
    return true
  }
  if (!onlineManager.isOnline()) {
    beepError()
    toast.error(t("Code {0} is not in the catalog on this computer. A connection is needed to look it up on the server.", [trimmed]))
    return false
  }
  try {
    const result = await get<LookupResult>(`products/lookup?code=${encodeURIComponent(trimmed)}`)
    if (result.item) {
      await rememberProduct(result.item)
      cart.add(result.item)
      beepOk()
      return true
    }
    if (result.variants.length) {
      await Promise.all(result.variants.map((v) => rememberProduct(v)))
      useVariantPicker.setState({ variants: result.variants })
      return true
    }
    throw new ApiProblem(404, "pos-product-not-found", t("No product has the code {0}.", [trimmed]))
  } catch (error) {
    beepError()
    toast.error(error instanceof ApiProblem && error.status === 404 ? t("No product has the code {0}.", [trimmed]) : errorMessage(error))
    return false
  }
}
