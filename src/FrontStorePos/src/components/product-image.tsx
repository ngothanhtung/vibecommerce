import { ImageIcon } from "lucide-react"
import { useProductImage } from "@/lib/product-image"
import { cn } from "@/lib/utils"

/** A product photo (square, cropped to fill), or a plain placeholder while there is none. */
export function ProductImage({ url, className }: { url: string | null | undefined; className?: string }) {
  const src = useProductImage(url)
  return (
    <div className={cn("flex items-center justify-center overflow-hidden bg-muted text-muted-foreground", className)}>
      {src ? <img src={src} alt="" draggable={false} className="size-full object-cover" /> : <ImageIcon aria-hidden className="size-1/3 max-h-8 max-w-8 opacity-40" />}
    </div>
  )
}
