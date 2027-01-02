import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useVendorOptions } from "@/lib/vendors"
import { StatusChip, YesNo, StatusDot } from "@/components/status"
import { CopyIcon, ExternalLinkIcon, FileIcon, ImageIcon, LanguagesIcon, PackageIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { useState, type ReactNode } from "react"
import { Link, useNavigate, useParams } from "react-router"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { formatDateTime, useMoney } from "@/lib/format"
import { t } from "@/lib/i18n"
import { useContentLanguages } from "@/lib/languages"
import { useSession } from "@/lib/session"
import { ConfirmAction } from "@/components/confirm"
import { DetailBody, DetailList, DetailRow, DetailSection, SectionMenu } from "@/components/detail-section"
import { DialogLoading, DialogView, useRouteDialog } from "@/components/form-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { ProductVariation } from "./parts"
import { LinkedProductsPanel } from "./linked-products"
import { ProductComponentsSection, ProductStockSection } from "./stock"
import { ProductPriceLists } from "@/pages/price-lists"
import { PriceDiscountRows, ProductDiscountsSection } from "./product-discounts"
import { NO_FILES, fetchProduct, flattenTree, htmlText, isMissingTranslation, productQueryKey, saveProduct, type Category, type NamedOption, type ProductVm } from "./model"

/*
  Product detail, laid out like the Medusa admin: read-only sections (main column: the product, its media,
  options, variants and content; side column: status, price, organisation, inventory). Each section's "…"
  menu opens that section's edit dialog as a nested route (/products/:id/edit/<section>).
*/

const yesNo = (value: boolean) => <YesNo value={value} />

/** "…" menu item that opens a nested route dialog. */
function EditItem({ to, children = t("Edit") }: { to: string; children?: ReactNode }) {
  const navigate = useNavigate()
  return (
    <DropdownMenuItem onClick={() => navigate(to)}>
      <PencilIcon aria-hidden /> {children}
    </DropdownMenuItem>
  )
}

/** Clamped plain-text preview of stored rich text. */
function TextPreview({ html, lines = 3 }: { html: string | null; lines?: 3 | 6 }) {
  const text = htmlText(html)
  if (!text) return null
  return <p className={lines === 3 ? "line-clamp-3" : "line-clamp-6"}>{text}</p>
}

function stockLabel(product: ProductVm, quantity: number) {
  if (!product.stockTrackingIsEnabled) return <span className="text-muted-foreground">{t("Not tracked")}</span>
  if (quantity <= 0) return <span className="text-destructive">{t("Out of stock")}</span>
  return t("{0} in stock", [quantity.toLocaleString()])
}

export default function ProductDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const money = useMoney()
  const session = useSession()
  const product = useQuery({ queryKey: productQueryKey(id), queryFn: () => fetchProduct(id!) })
  const categories = useQuery({ queryKey: ["categories"], queryFn: () => api<Category[]>("/api/categories") })
  const brands = useQuery({ queryKey: ["brands"], queryFn: () => api<NamedOption[]>("/api/brands") })
  const taxClasses = useQuery({ queryKey: ["tax-classes"], queryFn: () => api<NamedOption[]>("/api/tax-classes") })
  const vendors = useVendorOptions()
  const { others: languages } = useContentLanguages()
  const [deletingVariant, setDeletingVariant] = useState<ProductVariation | null>(null)

  const removeVariant = useMutation({
    mutationFn: (variant: ProductVariation) =>
      saveProduct({ ...product.data!, deletedMediaIds: [], variations: product.data!.variations.filter((v) => v.id !== variant.id) }, NO_FILES),
    onSuccess: (_result, variant) => {
      toast.success(t("Deleted variant {0}", [variant.name]))
      void queryClient.invalidateQueries({ queryKey: productQueryKey(id) })
    },
  })

  // Related / cross-sell lists save right away (the PUT carries the whole product).
  const saveLinks = useMutation({
    mutationFn: (patch: Pick<Partial<ProductVm>, "relatedProducts" | "crossSellProducts">) => saveProduct({ ...product.data!, deletedMediaIds: [], ...patch }, NO_FILES),
    onSuccess: () => {
      toast.success(t("Saved “{0}”", [product.data?.name ?? ""]))
      return queryClient.invalidateQueries({ queryKey: productQueryKey(id) })
    },
  })

  const removeProduct = useMutation({
    mutationFn: () => api(`/api/products/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success(t("Deleted “{0}”", [product.data?.name ?? ""]))
      void queryClient.invalidateQueries({ queryKey: ["products"] })
      close()
    },
  })

  if (!product.data) return <DialogLoading title={t("Products")} error={product.error} />
  const p = product.data
  const storefront = session.storefrontUrl.replace(/\/$/, "")
  const categoryNames = flattenTree(categories.data ?? []).filter(({ category }) => p.categoryIds.includes(category.id))
  const brand = brands.data?.find((b) => b.id === p.brandId)
  const taxClass = taxClasses.data?.find((tc) => tc.id === p.taxClassId)
  const vendor = vendors.data?.find((v) => v.id === p.vendorId)
  const images = p.productImages
  const hasVariants = p.options.length > 0
  const totalStock = hasVariants ? p.variations.reduce((sum, v) => sum + v.stockQuantity, 0) : p.stockQuantity
  const inventoryLink = `/inventory?q=${encodeURIComponent(p.name)}`

  return (
    <DialogView
      title={
        <span className="flex flex-wrap items-center gap-2">
          {p.name}
          <StatusChip tone={p.isPublished ? "green" : "grey"}>{p.isPublished ? t("For sale") : t("Hidden")}</StatusChip>
        </span>
      }
      description={t("Product #{0}", [p.id])}
      actions={
        <>
          <ConfirmAction
            trigger={
              <Button variant="outline" className="text-destructive hover:text-destructive">
                <Trash2Icon aria-hidden /> {t("Delete product")}
              </Button>
            }
            title={t("Delete “{0}”?", [p.name])}
            description={t("The product and its variants will be hidden from the store and the admin lists.")}
            confirmLabel={t("Delete product")}
            onConfirm={() => removeProduct.mutateAsync()}
          />
          <Button variant="outline" render={<a href={`${storefront}/${p.slug}`} target="_blank" rel="noreferrer" />}>
            <ExternalLinkIcon aria-hidden /> {t("View in store")}
          </Button>
        </>
      }
    >
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] 2xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="grid min-w-0 content-start gap-4">
          <DetailSection
            title={t("General information")}
            menu={
              <>
                <EditItem to="edit/general" />
                <DropdownMenuItem onClick={() => navigate(`/translations/product/${p.id}`)}>
                  <LanguagesIcon aria-hidden /> {t("Translations")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("clone")}>
                  <CopyIcon aria-hidden /> {t("Duplicate")}
                </DropdownMenuItem>
              </>
            }
          >
            <DetailList>
              <DetailRow label={t("Product name")}>{p.name}</DetailRow>
              <DetailRow label={t("Slug")}>
                <a className="text-primary underline-offset-4 hover:underline" href={`${storefront}/${p.slug}`} target="_blank" rel="noreferrer">
                  /{p.slug}
                </a>
              </DetailRow>
              <DetailRow label={t("Short description")}>
                <TextPreview html={p.shortDescription} />
              </DetailRow>
              <DetailRow label={t("Full description")}>
                <TextPreview html={p.description} lines={6} />
              </DetailRow>
              <DetailRow label={t("Specifications")}>
                <TextPreview html={p.specification} />
              </DetailRow>
              {languages.length ? (
                <DetailRow label={t("Translations")}>
                  <span className="flex flex-wrap gap-x-4 gap-y-1">
                    {languages.map((l) => {
                      const missing = isMissingTranslation(p, l.id)
                      return (
                        <StatusDot key={l.id} tone={missing ? "amber" : "green"}>
                          {l.name}: {missing ? t("not fully translated") : t("translated")}
                        </StatusDot>
                      )
                    })}
                  </span>
                </DetailRow>
              ) : null}
            </DetailList>
          </DetailSection>

          <DetailSection title={t("Images")} menu={<EditItem to="edit/media" />}>
            <DetailBody>
              {p.thumbnailImageUrl || images.length ? (
                <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5 xl:grid-cols-6" aria-label={t("Product images")}>
                  {p.thumbnailImageUrl ? (
                    <li className="relative aspect-square overflow-hidden rounded-lg border">
                      <img src={p.thumbnailImageUrl} alt={t("Thumbnail")} className="size-full object-cover" />
                      <Badge variant="secondary" className="absolute bottom-1 left-1">
                        {t("Thumbnail")}
                      </Badge>
                    </li>
                  ) : null}
                  {images.map((m) => (
                    <li key={m.id} className="aspect-square overflow-hidden rounded-lg border">
                      <img src={m.mediaUrl} alt="" className="size-full object-cover" />
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyLine icon={<ImageIcon aria-hidden />} text={t("No images yet. Add images so shoppers can see the product.")} />
              )}
            </DetailBody>
          </DetailSection>

          <DetailSection
            title={t("Options")}
            description={hasVariants ? undefined : t("Add options such as Size or Color if shoppers need to choose.")}
            menu={<EditItem to="edit/options">{hasVariants ? t("Edit options") : t("Add option")}</EditItem>}
          >
            {hasVariants ? (
              <DetailList>
                {p.options.map((o) => (
                  <DetailRow key={o.id} label={o.name}>
                    <span className="flex flex-wrap gap-1">
                      {o.values.map((v) => (
                        <Badge key={v.key} variant="outline">
                          {v.key}
                        </Badge>
                      ))}
                    </span>
                  </DetailRow>
                ))}
              </DetailList>
            ) : null}
          </DetailSection>

          {hasVariants ? (
            <DetailSection
              title={t("Variations")}
              description={t("{0} variants", [p.variations.length])}
              actions={
                <Button variant="outline" size="sm" render={<Link to="variants/new" />}>
                  <PlusIcon aria-hidden /> {t("Add variant")}
                </Button>
              }
            >
              <Table aria-label={t("Variations")}>
                <TableHeader>
                  <TableRow className="bg-muted/50 hover:bg-muted/50">
                    <TableHead className="w-14 pl-4">
                      <span className="sr-only">{t("Image")}</span>
                    </TableHead>
                    <TableHead>{t("Variations")}</TableHead>
                    <TableHead>SKU</TableHead>
                    {p.options.map((o) => (
                      <TableHead key={o.id}>{o.name}</TableHead>
                    ))}
                    <TableHead className="text-right">{t("Price")}</TableHead>
                    <TableHead>{t("Stock")}</TableHead>
                    <TableHead className="w-12 pr-4">
                      <span className="sr-only">{t("Actions")}</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {p.variations.map((v) => (
                    <TableRow key={v.id}>
                      <TableCell className="pl-4">
                        <span className="grid size-9 place-items-center overflow-hidden rounded-md border bg-muted/40">
                          {v.thumbnailImageUrl ? <img src={v.thumbnailImageUrl} alt="" className="size-full object-cover" /> : <ImageIcon className="size-4 text-muted-foreground" aria-hidden />}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Link className="font-medium hover:underline" to={`variants/${v.id}`}>
                          {v.optionCombinations.map((c) => c.value).join(" / ") || v.name}
                        </Link>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{v.sku || "—"}</TableCell>
                      {p.options.map((o) => {
                        const value = v.optionCombinations.find((c) => c.optionId === o.id)?.value
                        return <TableCell key={o.id}>{value ? <Badge variant="outline">{value}</Badge> : "—"}</TableCell>
                      })}
                      <TableCell className="text-right tabular-nums">
                        {money(v.price)}
                        {v.oldPrice ? <div className="text-xs text-muted-foreground line-through">{money(v.oldPrice)}</div> : null}
                      </TableCell>
                      <TableCell className="tabular-nums">{stockLabel(p, v.stockQuantity)}</TableCell>
                      <TableCell className="pr-4">
                        <SectionMenu label={v.name}>
                          <EditItem to={`variants/${v.id}`} />
                          <DropdownMenuItem onClick={() => navigate(`/inventory?q=${encodeURIComponent(v.name)}`)}>
                            <PackageIcon aria-hidden /> {t("View stock")}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" onClick={() => setDeletingVariant(v)}>
                            <Trash2Icon aria-hidden /> {t("Delete")}
                          </DropdownMenuItem>
                        </SectionMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {/* Opened from a row menu, so the confirmation lives outside the (closing) menu. */}
              <ConfirmAction
                open={deletingVariant !== null}
                onOpenChange={(open) => !open && setDeletingVariant(null)}
                title={t("Delete variant {0}?", [deletingVariant?.name ?? ""])}
                description={t("The variant is hidden from the store; past orders are kept.")}
                confirmLabel={t("Delete variant")}
                onConfirm={() => removeVariant.mutateAsync(deletingVariant!)}
              />
            </DetailSection>
          ) : null}

          <ProductDiscountsSection productId={p.id} />
          <ProductPriceLists productId={p.id} />

          <DetailSection title={t("Attributes")} menu={<EditItem to="edit/attributes" />}>
            {p.attributes.length ? (
              <DetailList>
                {p.attributes.map((a) => (
                  <DetailRow key={a.id} label={a.name} hint={a.groupName}>
                    {a.value}
                  </DetailRow>
                ))}
              </DetailList>
            ) : (
              <DetailBody>
                <EmptyLine text={t("No attributes yet. Attributes appear as a specification table on the product page.")} />
              </DetailBody>
            )}
          </DetailSection>

          <LinkedProductsPanel
            title={t("Related products")}
            description={t("Shown at the bottom of the product page under “Frequently bought together”.")}
            items={p.relatedProducts}
            excludeId={p.id}
            saving={saveLinks.isPending}
            onChange={(next) => saveLinks.mutateAsync({ relatedProducts: next })}
          />

          <LinkedProductsPanel
            title={t("Cross-sell suggestions")}
            description={t("Shown at the bottom of the product page, below related products, as extra suggestions.")}
            items={p.crossSellProducts}
            excludeId={p.id}
            saving={saveLinks.isPending}
            onChange={(next) => saveLinks.mutateAsync({ crossSellProducts: next })}
          />

          <DetailSection title={t("Attached documents")} menu={<EditItem to="edit/documents" />}>
            <DetailBody>
              {p.productDocuments.length ? (
                <ul className="grid gap-2">
                  {p.productDocuments.map((m) => (
                    <li key={m.id} className="flex items-center gap-2 text-sm">
                      <FileIcon className="size-4 text-muted-foreground" aria-hidden />
                      <a className="text-primary underline-offset-4 hover:underline" href={m.mediaUrl} target="_blank" rel="noreferrer">
                        {m.caption || m.mediaUrl.split("/").at(-1)}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyLine icon={<FileIcon aria-hidden />} text={t("No documents yet.")} />
              )}
            </DetailBody>
          </DetailSection>

          <DetailSection title={t("Search engine optimization (SEO)")} menu={<EditItem to="edit/seo" />}>
            <DetailList>
              <DetailRow label={t("Page title")}>{p.metaTitle}</DetailRow>
              <DetailRow label={t("Keyword")}>{p.metaKeywords}</DetailRow>
              <DetailRow label={t("Description")}>{p.metaDescription}</DetailRow>
            </DetailList>
          </DetailSection>
        </div>

        <div className="grid content-start gap-4">
          <DetailSection title={t("Status")} menu={<EditItem to="edit/status" />}>
            <DetailList>
              <DetailRow label={t("Visible in the store")}>{yesNo(p.isPublished)}</DetailRow>
              <DetailRow label={t("Featured products")}>{yesNo(p.isFeatured)}</DetailRow>
            </DetailList>
          </DetailSection>

          <DetailSection title={t("Price")} menu={<EditItem to="edit/pricing" />}>
            <DetailList>
              <DetailRow label={t("Price")} hint={hasVariants ? t("Default price for new variants") : undefined}>
                <span className="tabular-nums">{money(p.price)}</span>
              </DetailRow>
              <DetailRow label={t("Original price")}>{p.oldPrice !== null ? <span className="tabular-nums line-through">{money(p.oldPrice)}</span> : null}</DetailRow>
              <DetailRow label={t("Sale price")}>
                {p.specialPrice !== null ? (
                  <>
                    <span className="tabular-nums">{money(p.specialPrice)}</span>
                    {p.specialPriceStart || p.specialPriceEnd ? (
                      <span className="block text-xs text-muted-foreground">
                        {formatDateTime(p.specialPriceStart)} – {formatDateTime(p.specialPriceEnd)}
                      </span>
                    ) : null}
                  </>
                ) : null}
              </DetailRow>
              <PriceDiscountRows productId={p.id} />
              <DetailRow label={t("Allow ordering")}>{yesNo(p.isAllowToOrder)}</DetailRow>
              <DetailRow label={t("Contact for a quote")}>{yesNo(p.isCallForPricing)}</DetailRow>
              <DetailRow label={t("Gift cards")}>{p.isGiftCard ? (p.giftCardType === 1 ? t("Physical") : t("Virtual")) : yesNo(false)}</DetailRow>
            </DetailList>
          </DetailSection>

          <DetailSection title={t("Classification")} menu={<EditItem to="edit/organize" />}>
            <DetailList>
              <DetailRow label={t("Category")}>
                {categoryNames.length ? (
                  <span className="flex flex-wrap gap-1">
                    {categoryNames.map(({ category }) => (
                      <Badge key={category.id} variant="outline">
                        {category.name.split(" >> ").at(-1)}
                      </Badge>
                    ))}
                  </span>
                ) : null}
              </DetailRow>
              <DetailRow label={t("Brands")}>{brand?.name}</DetailRow>
              <DetailRow label={t("Tax class")}>{taxClass?.name}</DetailRow>
              {p.vendorId ? <DetailRow label={t("Sellers")}>{vendor?.name ?? `#${p.vendorId}`}</DetailRow> : null}
            </DetailList>
          </DetailSection>

          <DetailSection
            title={t("Inventory")}
            menu={
              <>
                <EditItem to="edit/inventory" />
                <DropdownMenuItem onClick={() => navigate(inventoryLink)}>
                  <PackageIcon aria-hidden /> {t("View stock")}
                </DropdownMenuItem>
              </>
            }
          >
            <DetailList>
              <DetailRow label={t("SKU")}>{p.sku}</DetailRow>
              <DetailRow label={t("Barcode (GTIN)")}>{p.gtin}</DetailRow>
              <DetailRow label={t("Track stock")}>{yesNo(p.stockTrackingIsEnabled)}</DetailRow>
              <DetailRow label={t("Weight")}>{p.weight ? t("{0} g", [p.weight.toLocaleString()]) : null}</DetailRow>
              <DetailRow label={t("Available")} hint={hasVariants ? t("All variants combined") : undefined}>
                <span className="tabular-nums">{stockLabel(p, totalStock)}</span>
              </DetailRow>
            </DetailList>
          </DetailSection>
          {!hasVariants ? <ProductStockSection productId={p.id} /> : null}
          {!hasVariants ? <ProductComponentsSection productId={p.id} /> : null}
        </div>
      </div>
    </DialogView>
  )
}

function EmptyLine({ icon, text }: { icon?: ReactNode; text: string }) {
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground [&_svg]:size-4">
      {icon}
      {text}
    </p>
  )
}
