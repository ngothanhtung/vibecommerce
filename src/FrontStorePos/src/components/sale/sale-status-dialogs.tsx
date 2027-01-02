import { CheckCircle2Icon, PrinterIcon, WifiOffIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DialogClose, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item"
import { Spinner } from "@/components/ui/spinner"
import { cart } from "@/lib/cart"
import type { CatalogItem } from "@/lib/db"
import { useMoney } from "@/lib/format"
import { t } from "@/lib/i18n"
import { useVariantPicker } from "@/lib/lookup"
import { useOnline } from "@/lib/network"
import { printReceipt } from "@/lib/printing"
import { dismissDone, resendPending, useSale } from "@/lib/sale"
import { priceNow } from "@/lib/catalog"

/** A sale was sent without an answer yet: nothing else can be sold until the server says what happened. */
export function ConfirmingDialog({ registerId }: { registerId: number }) {
  const money = useMoney()
  const online = useOnline()
  const pending = useSale((s) => s.pending)
  const confirming = useSale((s) => s.confirming)
  const open = !!pending
  const total = pending?.cart.lines.reduce((sum, l) => sum + l.price * l.quantity, 0) ?? 0

  return (
    <Dialog open={open} onOpenChange={() => {}} disablePointerDismissal>
      <DialogContent showCloseButton={false} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{confirming ? t("Confirming the sale") : t("Sending the sale")}</DialogTitle>
          <DialogDescription>
            {confirming
              ? t("The server has not answered. The sale is sent again with the same id once the connection is back, so it is never created twice. Do not hand over the goods or take more money yet.")
              : t("Waiting for the server to record the sale…")}
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-3 rounded-lg bg-muted px-4 py-3">
          {confirming && !online ? <WifiOffIcon className="size-5 text-destructive" /> : <Spinner className="size-5" />}
          <div>
            <div>{t("{0} items · about {1}", [pending?.cart.lines.length ?? 0, money(total)])}</div>
            <div className="text-xs text-muted-foreground">{pending?.request.payment.method === "cash" ? t("Cash") : t("VietQR transfer")}</div>
          </div>
        </div>
        {confirming && (
          <DialogFooter>
            <Button size="lg" disabled={!online} onClick={() => void resendPending(registerId)}>
              {t("Retry now")}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** A paid sale: the change to give back (cash) and a reprint button; Enter starts the next sale. */
export function DoneDialog() {
  const money = useMoney()
  const done = useSale((s) => s.done)
  return (
    <Dialog open={!!done} onOpenChange={(open) => !open && dismissDone()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CheckCircle2Icon className="size-5 text-emerald-600" />
            {t("Order #{0} paid", [done?.orderId])}
          </DialogTitle>
          <DialogDescription>{done?.replayed ? t("The server had already recorded this sale (resent).") : t("Total {0}", [money(done?.total)])}</DialogDescription>
        </DialogHeader>
        {done?.change != null && (
          <div className="flex items-baseline justify-between rounded-lg bg-muted px-4 py-3">
            <span className="text-base">{t("Change")}</span>
            <span className="text-4xl font-medium tabular-nums">{money(done.change)}</span>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" size="lg" onClick={() => done && void printReceipt(done.orderId, true)}>
            <PrinterIcon data-icon="inline-start" />
            {t("Reprint")}
          </Button>
          <Button size="lg" autoFocus onClick={dismissDone}>
            {t("New sale (Enter)")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** The scanned code belongs to a product with variants: pick one. */
export function VariantDialog() {
  const money = useMoney()
  const variants = useVariantPicker((s) => s.variants)
  const close = () => useVariantPicker.setState({ variants: null })
  const pick = (item: CatalogItem) => {
    cart.add(item)
    close()
  }
  return (
    <Dialog open={!!variants} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("Choose a variant")}</DialogTitle>
          <DialogDescription>{variants?.[0]?.parentName}</DialogDescription>
        </DialogHeader>
        <ItemGroup className="max-h-96 overflow-auto">
          {variants?.map((v) => (
            <Item key={v.id} variant="outline" render={<button type="button" />} className="min-h-12 text-left" onClick={() => pick(v)}>
              <ItemContent>
                <ItemTitle>{v.name}</ItemTitle>
                <ItemDescription>{[v.sku, v.available != null ? t("{0} left", [v.available]) : null].filter(Boolean).join(" · ")}</ItemDescription>
              </ItemContent>
              <span className="tabular-nums">{money(priceNow(v))}</span>
            </Item>
          ))}
        </ItemGroup>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>{t("Close")}</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
