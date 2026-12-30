import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"

export type StoreLanguage = { id: string; name: string; isEnabled: boolean; isDefault: boolean }

/**
 * The languages content is written in: the store's default (the originals) and the other enabled ones (translations).
 * `others` is empty in a store with one language: forms then show no language tabs.
 */
export function useContentLanguages() {
  const { data } = useQuery({ queryKey: ["languages"], queryFn: () => api<StoreLanguage[]>("/api/languages") })
  return { main: data?.find((l) => l.isDefault), others: (data ?? []).filter((l) => l.isEnabled && !l.isDefault) }
}

/** "vi-VN" -> "VI", for narrow places. */
export const shortLanguage = (id: string) => id.split("-")[0].toUpperCase()
