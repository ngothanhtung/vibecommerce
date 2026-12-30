import { invoke } from "@tauri-apps/api/core"
import { useEffect, useState } from "react"
import { db } from "@/lib/db"
import { inTauri } from "@/lib/native"

/*
  Product photos on the menu. The page may not load server images (CSP: no server origin), so Rust fetches them
  (`pos_image`: only /user-content/ files of the paired server, ≤ 2 MB; keyed by that path, see mediaPath) and they are kept in IndexedDB, so the menu
  keeps its photos offline and after a restart. Storage on another host (S3, Azure: absolute URLs) shows no photo.
*/

const MAX_PARALLEL = 4
const objectUrls = new Map<string, Promise<string | null>>()
const queue: (() => void)[] = []
let running = 0

/**
  Server path of a product photo, the key it is fetched and kept under: the catalog sends absolute URLs on the server's
  address (`https://host/user-content/a.jpg`), Rust takes the path on the paired server. Spaces and non-ASCII letters
  are percent-encoded (Rust refuses raw ones). Null = not a photo of this server (other host storage, other path).
*/
export function mediaPath(url: string | null | undefined) {
  if (!url) return null
  let path = url
  if (/^https?:\/\//i.test(url)) {
    try {
      path = new URL(url).pathname
    } catch {
      return null
    }
  }
  path = path.replace(/[^\x21-\x7e]/gu, (c) => encodeURIComponent(c))
  return path.startsWith("/user-content/") && !path.includes("?") ? path : null
}

async function limited<T>(work: () => Promise<T>) {
  if (running >= MAX_PARALLEL) await new Promise<void>((resolve) => queue.push(resolve))
  running++
  try {
    return await work()
  } finally {
    running--
    queue.shift()?.()
  }
}

async function load(url: string) {
  const stored = await db.images.get(url).catch(() => undefined)
  if (stored) return URL.createObjectURL(new Blob([stored.data], { type: stored.type }))
  const file = await limited(() => invoke<{ contentType: string; data: string }>("pos_image", { path: url }))
  const data = Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0)).buffer
  // Keeping it is a bonus: if it cannot be saved, the photo is fetched again next time.
  await db.images.put({ url, type: file.contentType, data, savedAt: Date.now() }).catch((error) => console.warn("product photo not kept", url, error))
  return URL.createObjectURL(new Blob([data], { type: file.contentType }))
}

/** Object URL of a product photo, loaded once per app run (null = none, not loaded yet or failed). */
export function useProductImage(url: string | null | undefined) {
  const key = inTauri ? mediaPath(url) : null
  const [loaded, setLoaded] = useState<{ key: string; src: string | null } | null>(null)
  useEffect(() => {
    if (!key) return
    let current = true
    let promise = objectUrls.get(key)
    if (!promise) {
      // A failure is forgotten, so the photo is tried again the next time the tile shows (e.g. back online).
      promise = load(key).catch((error) => (console.warn("product photo not loaded", key, error), objectUrls.delete(key), null))
      objectUrls.set(key, promise)
    }
    void promise.then((src) => current && setLoaded({ key, src }))
    return () => {
      current = false
    }
  }, [key])
  return key && loaded?.key === key ? loaded.src : null
}
