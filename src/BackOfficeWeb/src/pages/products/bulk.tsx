import { useQuery } from "@tanstack/react-query"
import { useState } from "react"
import { api } from "@/lib/api"
import { t } from "@/lib/i18n"
import { dialogBody, dialogHeaderBar } from "@/lib/dialog"
import { Field, Section, SelectInput } from "@/components/common"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { flattenTree, type Category, type NamedOption } from "./model"

export type BulkOrganize = "add" | "remove" | "brand"

const TITLE: Record<BulkOrganize, string> = {
  add: t("Thêm vào danh mục"),
  remove: t("Bỏ khỏi danh mục"),
  brand: t("Đổi thương hiệu"),
}

/** One category or brand for every product picked in the list. */
export function BulkOrganizeDialog({
  mode,
  count,
  saving,
  onClose,
  onSave,
}: {
  mode: BulkOrganize | null
  count: number
  saving: boolean
  onClose: () => void
  onSave: (change: { addCategoryId?: number; removeCategoryId?: number; brandId?: number }) => void
}) {
  return (
    <Dialog open={mode !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        {mode ? <Body mode={mode} count={count} saving={saving} onClose={onClose} onSave={onSave} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function Body({ mode, count, saving, onClose, onSave }: Omit<Parameters<typeof BulkOrganizeDialog>[0], "mode"> & { mode: BulkOrganize }) {
  const [id, setId] = useState("")
  const isBrand = mode === "brand"
  const categories = useQuery({ queryKey: ["categories"], queryFn: () => api<Category[]>("/api/categories"), enabled: !isBrand })
  const brands = useQuery({ queryKey: ["brands"], queryFn: () => api<NamedOption[]>("/api/brands"), enabled: isBrand })
  const options = isBrand
    ? (brands.data ?? []).map((b) => ({ value: b.id, label: b.name }))
    : flattenTree(categories.data ?? []).map(({ category, depth }) => ({
        value: category.id,
        label: `${"— ".repeat(depth)}${category.name.split(" >> ").at(-1) ?? category.name}`,
      }))

  return (
    <>
      <DialogHeader className={dialogHeaderBar}>
        <DialogTitle>{TITLE[mode]}</DialogTitle>
        <DialogDescription>{t("Áp dụng cho {0} sản phẩm đã chọn.", [count])}</DialogDescription>
      </DialogHeader>
      <div className={dialogBody}>
        <Section title={isBrand ? t("Thương hiệu") : t("Danh mục")}>
          <Field label={isBrand ? t("Thương hiệu") : t("Danh mục")} htmlFor="bulk-target" required>
            <SelectInput id="bulk-target" className="w-full" value={id} onValueChange={setId} placeholder={t("— Chọn —")} options={options} />
          </Field>
        </Section>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t("Huỷ")}
        </Button>
        <Button
          type="button"
          disabled={!id || saving}
          onClick={() => onSave(mode === "add" ? { addCategoryId: Number(id) } : mode === "remove" ? { removeCategoryId: Number(id) } : { brandId: Number(id) })}
        >
          {saving ? t("Đang lưu…") : t("Áp dụng")}
        </Button>
      </DialogFooter>
    </>
  )
}
