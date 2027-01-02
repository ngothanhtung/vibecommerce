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
    ? t("Mua {0} tặng {1}", [rule.buyQuantity, rule.getQuantity])
    : t("Mua {0}, giảm {1} cho {2} sản phẩm", [rule.buyQuantity, rule.usePercentage ? `${rule.discountPercentage}%` : money(rule.discountAmount), rule.getQuantity])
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
      <Button type="button" variant="ghost" size="icon-sm" aria-label={t("Bỏ {0}", [name])} onClick={onClick}>
        <Trash2Icon />
      </Button>
    </TableCell>
  )
  return (
    <>
      <DetailBody className="flex flex-wrap gap-2 border-b">
        <Button type="button" variant="outline" size="sm" onClick={() => setPicking("products")}>
          <ListPlusIcon aria-hidden /> {t("Chọn sản phẩm")}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => setPicking("categories")}>
          <ListPlusIcon aria-hidden /> {t("Chọn danh mục")}
        </Button>
      </DetailBody>
      {products.length + categories.length ? (
        <Table aria-label={caption}>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead className="pl-4">{t("Tên")}</TableHead>
              <TableHead className="w-28">{t("Loại")}</TableHead>
              <TableHead className="w-28">{t("Trạng thái")}</TableHead>
              <TableHead className="w-12 pr-4">
                <span className="sr-only">{t("Thao tác")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {categories.map((item) => {
              const option = categoryOptions.find((x) => x.id === item.id)
              return (
                <TableRow key={`c${item.id}`}>
                  <TableCell className="pl-4 font-medium whitespace-normal">{option?.name ?? item.name}</TableCell>
                  <TableCell className="text-muted-foreground">{t("Danh mục")}</TableCell>
                  <TableCell>{option?.isPublished === undefined ? "—" : <FlagDot on={option.isPublished} onLabel={t("Đang hiện")} offLabel={t("Đang ẩn")} />}</TableCell>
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
                <TableCell className="text-muted-foreground">{t("Sản phẩm")}</TableCell>
                <TableCell>
                  <FlagDot on={item.isPublished} onLabel={t("Đang bán")} offLabel={t("Đang ẩn")} />
                </TableCell>
                {remove(item.name, () => onProducts(products.filter((x) => x.id !== item.id)))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <DetailBody>
          <p className="text-sm text-muted-foreground">{t("Chưa chọn sản phẩm hay danh mục nào.")}</p>
        </DetailBody>
      )}
      <ProductPickerDialog
        open={picking === "products"}
        onOpenChange={(open) => setPicking(open ? "products" : null)}
        title={caption}
        description={t("Gồm mọi biến thể của các sản phẩm này.")}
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
        column={t("Danh mục")}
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
          <DetailSection title={t("Khách mua")} description={t("Mua đủ số lượng này, tính chung trên các sản phẩm và danh mục được chọn.")}>
            <DetailBody className="border-b">
              <Field label={t("Số lượng mua")} htmlFor="cr-buy" required error={errors.buyQuantity}>
                <NumberInput id="cr-buy" decimals={0} min={1} value={rule.buyQuantity || null} onValueChange={(v) => onChange({ buyQuantity: v ?? 0 })} />
              </Field>
            </DetailBody>
            <TargetList
              caption={t("Khách mua")}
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
          <DetailSection title={t("Khách được tặng hoặc giảm")} description={t("Khách tự thêm món được tặng vào giỏ; món rẻ nhất được tính là món tặng.")}>
            <DetailBody className="grid gap-4 border-b">
              <Field label={t("Số lượng tặng")} htmlFor="cr-get" required error={errors.getQuantity}>
                <NumberInput id="cr-get" decimals={0} min={1} value={rule.getQuantity || null} onValueChange={(v) => onChange({ getQuantity: v ?? 0 })} />
              </Field>
              <SwitchField
                id="cr-same"
                label={t("Cùng loại với món mua")}
                description={t("Ví dụ mua 2 tặng 1: trong giỏ có 3 món thì 1 món được tặng.")}
                checked={rule.getsSameProducts}
                onCheckedChange={(getsSameProducts) => onChange({ getsSameProducts })}
              />
            </DetailBody>
            {rule.getsSameProducts ? null : (
              <TargetList
                caption={t("Khách được tặng hoặc giảm")}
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
          label={t("Gồm danh mục con")}
          description={t("Sản phẩm trong các danh mục con của danh mục đã chọn cũng được tính.")}
          checked={rule.appliedToSubCategories}
          onCheckedChange={(appliedToSubCategories) => onChange({ appliedToSubCategories })}
        />
      ) : null}
      <p className="text-sm text-muted-foreground">
        {t("Tóm tắt: {0}.", [buyGetLabel(rule, money)])}{" "}
        {rule.maxUsesPerOrder ? t("Áp dụng tối đa {0} lần trong một đơn.", [rule.maxUsesPerOrder]) : t("Áp dụng nhiều lần nếu giỏ hàng đủ số lượng.")}
      </p>
    </div>
  )
}
