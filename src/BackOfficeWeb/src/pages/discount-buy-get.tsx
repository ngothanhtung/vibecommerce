import { ListPlusIcon, Trash2Icon } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router"
import { useMoney } from "@/lib/format"
import { t } from "@/lib/i18n"
import { Field, SwitchField } from "@/components/common"
import { DetailBody, DetailSection } from "@/components/detail-section"
import { NumberInput } from "@/components/number-input"
import { FlagDot } from "@/components/status"
import { Button } from "@/components/ui/button"
import { FieldError } from "@/components/ui/field"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { TargetPickerDialog, type TargetOption } from "@/pages/discount-targets"
import { ProductPickerDialog } from "@/pages/products/linked-products"
import type { ProductLink } from "@/pages/products/parts"

/*
  "Buy X get Y": what the shopper has to buy and what they get for it. Each side is a number of units of the
  chosen products and categories; the gift may also be of the products bought ("buy 2 get 1 of the same").
*/

type Named = { id: number; name: string }

export type BuyGetRule = {
  buyQuantity: number
  getQuantity: number
  maxUsesPerOrder: number | null
  getsSameProducts: boolean
  appliedToSubCategories: boolean
  products: ProductLink[]
  categories: Named[]
  getProducts: ProductLink[]
  getCategories: Named[]
  usePercentage: boolean
  discountPercentage: number
  discountAmount: number
}

/** "Mua 2 tặng 1", "Mua 2, giảm 50% cho 1 sản phẩm". */
export function buyGetLabel(rule: Pick<BuyGetRule, "buyQuantity" | "getQuantity" | "usePercentage" | "discountPercentage" | "discountAmount">, money: (value: number) => string) {
  return rule.usePercentage && rule.discountPercentage === 100
    ? t("Buy {0} get {1} free", [rule.buyQuantity, rule.getQuantity])
    : t("Buy {0}, get {1} off {2} item(s)", [rule.buyQuantity, rule.usePercentage ? `${rule.discountPercentage}%` : money(rule.discountAmount), rule.getQuantity])
}

/** Products and categories in one table, with a picker for each. */
function TargetList({
  caption,
  products,
  categories,
  categoryOptions,
  onProducts,
  onCategories,
}: {
  caption: string
  products: ProductLink[]
  categories: Named[]
  categoryOptions: TargetOption[]
  onProducts: (next: ProductLink[]) => void
  onCategories: (next: Named[]) => void
}) {
  const [picking, setPicking] = useState<"products" | "categories" | null>(null)
  const remove = (name: string, onClick: () => void) => (
    <TableCell className="w-12 pr-4 text-right">
      <Button type="button" variant="ghost" size="icon-sm" aria-label={t("Remove {0}", [name])} onClick={onClick}>
        <Trash2Icon />
      </Button>
    </TableCell>
  )
  return (
    <>
      <DetailBody className="flex flex-wrap gap-2 border-b">
        <Button type="button" variant="outline" size="sm" onClick={() => setPicking("products")}>
          <ListPlusIcon aria-hidden /> {t("Choose products")}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => setPicking("categories")}>
          <ListPlusIcon aria-hidden /> {t("Pick categories")}
        </Button>
      </DetailBody>
      {products.length + categories.length ? (
        <Table aria-label={caption}>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead className="pl-4">{t("Name")}</TableHead>
              <TableHead className="w-28">{t("Type")}</TableHead>
              <TableHead className="w-28">{t("Status")}</TableHead>
              <TableHead className="w-12 pr-4">
                <span className="sr-only">{t("Actions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {categories.map((item) => {
              const option = categoryOptions.find((x) => x.id === item.id)
              return (
                <TableRow key={`c${item.id}`}>
                  <TableCell className="pl-4 font-medium whitespace-normal">{option?.name ?? item.name}</TableCell>
                  <TableCell className="text-muted-foreground">{t("Category")}</TableCell>
                  <TableCell>{option?.isPublished === undefined ? "—" : <FlagDot on={option.isPublished} onLabel={t("Shown")} offLabel={t("Hidden")} />}</TableCell>
                  {remove(item.name, () => onCategories(categories.filter((x) => x.id !== item.id)))}
                </TableRow>
              )
            })}
            {products.map((item) => (
              <TableRow key={`p${item.id}`}>
                <TableCell className="pl-4 whitespace-normal">
                  <Link className="font-medium hover:underline" to={`/products/${item.id}`}>
                    {item.name}
                  </Link>
                  {item.sku ? <span className="block text-xs text-muted-foreground">{item.sku}</span> : null}
                </TableCell>
                <TableCell className="text-muted-foreground">{t("Products")}</TableCell>
                <TableCell>
                  <FlagDot on={item.isPublished} onLabel={t("For sale")} offLabel={t("Hidden")} />
                </TableCell>
                {remove(item.name, () => onProducts(products.filter((x) => x.id !== item.id)))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <DetailBody>
          <p className="text-sm text-muted-foreground">{t("No products or categories chosen yet.")}</p>
        </DetailBody>
      )}
      <ProductPickerDialog
        open={picking === "products"}
        onOpenChange={(open) => setPicking(open ? "products" : null)}
        title={caption}
        description={t("Includes every variant of these products.")}
        value={products}
        onConfirm={(next) => {
          onProducts(next)
          setPicking(null)
        }}
      />
      <TargetPickerDialog
        open={picking === "categories"}
        onOpenChange={(open) => setPicking(open ? "categories" : null)}
        title={caption}
        column={t("Category")}
        options={categoryOptions}
        value={categories}
        onConfirm={(next) => {
          onCategories(next)
          setPicking(null)
        }}
      />
    </>
  )
}

export function BuyGetPanels({
  rule,
  categoryOptions,
  errors,
  onChange,
}: {
  rule: BuyGetRule
  categoryOptions: TargetOption[]
  errors: Record<string, string>
  onChange: (next: Partial<BuyGetRule>) => void
}) {
  const money = useMoney()
  const hasCategories = rule.categories.length > 0 || (!rule.getsSameProducts && rule.getCategories.length > 0)
  return (
    <div className="grid gap-4">
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="grid gap-2">
          <DetailSection title={t("Customer buys")} description={t("This many units in total of the chosen products and categories.")}>
            <DetailBody className="border-b">
              <Field label={t("Quantity to buy")} htmlFor="cr-buy" required error={errors.buyQuantity}>
                <NumberInput id="cr-buy" decimals={0} min={1} value={rule.buyQuantity || null} onValueChange={(v) => onChange({ buyQuantity: v ?? 0 })} />
              </Field>
            </DetailBody>
            <TargetList
              caption={t("Customer buys")}
              products={rule.products}
              categories={rule.categories}
              categoryOptions={categoryOptions}
              onProducts={(products) => onChange({ products })}
              onCategories={(categories) => onChange({ categories })}
            />
          </DetailSection>
          {errors.targets ? <FieldError>{errors.targets}</FieldError> : null}
        </div>
        <div className="grid gap-2">
          <DetailSection title={t("Customer gets")} description={t("Customers add the gift to the cart themselves; the cheapest units count as the gift.")}>
            <DetailBody className="grid gap-4 border-b">
              <Field label={t("Quantity given")} htmlFor="cr-get" required error={errors.getQuantity}>
                <NumberInput id="cr-get" decimals={0} min={1} value={rule.getQuantity || null} onValueChange={(v) => onChange({ getQuantity: v ?? 0 })} />
              </Field>
              <SwitchField
                id="cr-same"
                label={t("Same products as bought")}
                description={t("For example buy 2 get 1: with 3 in the cart, one is free.")}
                checked={rule.getsSameProducts}
                onCheckedChange={(getsSameProducts) => onChange({ getsSameProducts })}
              />
            </DetailBody>
            {rule.getsSameProducts ? null : (
              <TargetList
                caption={t("Customer gets")}
                products={rule.getProducts}
                categories={rule.getCategories}
                categoryOptions={categoryOptions}
                onProducts={(getProducts) => onChange({ getProducts })}
                onCategories={(getCategories) => onChange({ getCategories })}
              />
            )}
          </DetailSection>
          {errors.getTargets ? <FieldError>{errors.getTargets}</FieldError> : null}
        </div>
      </div>
      {hasCategories ? (
        <SwitchField
          id="cr-subcats"
          label={t("Apply to subcategories")}
          description={t("Products in subcategories of the chosen categories count too.")}
          checked={rule.appliedToSubCategories}
          onCheckedChange={(appliedToSubCategories) => onChange({ appliedToSubCategories })}
        />
      ) : null}
      <p className="text-sm text-muted-foreground">
        {t("Summary: {0}.", [buyGetLabel(rule, money)])}{" "}
        {rule.maxUsesPerOrder ? t("Applies at most {0} time(s) per order.", [rule.maxUsesPerOrder]) : t("Applies as many times as the cart has enough units.")}
      </p>
    </div>
  )
}
