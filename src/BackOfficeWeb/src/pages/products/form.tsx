import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState, type FormEvent } from "react"
import { toast } from "sonner"
import { ApiError, api } from "@/lib/api"
import { Section } from "@/components/common"
import { FieldError } from "@/components/ui/field"
import { DialogForm, useRouteDialog } from "@/components/form-dialog"
import { t } from "@/lib/i18n"
import { AttributesEditor, VariationsEditor } from "./parts"
import { LinkedProductsPanel } from "./linked-products"
import { DocumentsFields, GeneralFields, InventoryFields, MediaFields, OrganizeFields, PricingFields, SeoFields, StatusFields } from "./fields"
import { EMPTY_PRODUCT, NO_FILES, fieldErrors, saveProduct, validateProduct, type NamedOption, type ProductFiles, type ProductSetter, type ProductVm } from "./model"


/**
 * "Add product": every group of the product on one form. After saving, the dialog turns into the
 * product's detail view (/products/:id), where each section is edited on its own.
 */
export default function ProductCreatePage() {
  const { replacePath } = useRouteDialog()
  const queryClient = useQueryClient()
  const defaultTax = useQuery({ queryKey: ["tax-classes", "default"], queryFn: () => api<NamedOption | null>("/api/tax-classes/default") })

  const [form, setForm] = useState<ProductVm>(EMPTY_PRODUCT)
  const [files, setFiles] = useState<ProductFiles>(NO_FILES)
  const [slugTouched, setSlugTouched] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [taxApplied, setTaxApplied] = useState(false)

  // Pre-select the store's default tax class once it has loaded (adjusting state while rendering, no effect).
  if (!taxApplied && defaultTax.data !== undefined) {
    setTaxApplied(true)
    if (defaultTax.data?.id && form.taxClassId === null) setForm((f) => ({ ...f, taxClassId: defaultTax.data!.id }))
  }

  const set: ProductSetter = (key, value) => setForm((f) => ({ ...f, [key]: value }))

  const save = useMutation({
    mutationFn: () => saveProduct(form, files),
    onSuccess: (saved) => {
      toast.success(t("Added “{0}”", [form.name]))
      void queryClient.invalidateQueries({ queryKey: ["products"] })
      replacePath(`/products/${saved.id}`)
    },
    onError: (error) => {
      if (error instanceof ApiError) setErrors(fieldErrors(error.fieldErrors))
    },
  })

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (save.isPending) return
    const next = validateProduct(form)
    setErrors(next)
    if (Object.keys(next).length) {
      toast.error(t("Check the highlighted fields."))
      return
    }
    save.mutate()
  }

  return (
    <DialogForm
      title={t("Add product")}
      description={t("Fill in the basic details, price and images. You can edit more later.")}
      onSubmit={submit}
      submitting={save.isPending}
      submitLabel={t("Add product")}
    >
      <div inert={save.isPending} className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] 2xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="grid min-w-0 content-start gap-6">
          <Section title={t("General information")}>
            <GeneralFields form={form} set={set} errors={errors} setForm={setForm} slugTouched={slugTouched} onSlugTouched={() => setSlugTouched(true)} />
          </Section>
          <Section title={t("Price")}>
            <PricingFields form={form} set={set} errors={errors} />
          </Section>
          <Section title={t("Images")} description={t("The thumbnail appears in product lists; other images appear in the product page gallery.")}>
            <MediaFields form={form} set={set} files={files} setFiles={setFiles} />
          </Section>
          <Section title={t("Options and variations")} description={t("For example size or color. Each variation has its own price, SKU, image and stock.")}>
            <VariationsEditor
              productName={form.name}
              baseSku={form.sku}
              basePrice={form.price}
              baseOldPrice={form.oldPrice}
              options={form.options}
              variations={form.variations}
              onChange={(next) => setForm((f) => ({ ...f, ...next }))}
            />
            {errors.variations ? <FieldError>{errors.variations}</FieldError> : null}
          </Section>
          <Section title={t("Attributes")} description={t("Table-style specifications such as Origin or Material. Manage the attribute list under Product attributes.")}>
            <AttributesEditor attributes={form.attributes} onChange={(attributes) => set("attributes", attributes)} />
          </Section>
          <LinkedProductsPanel
            title={t("Related products")}
            description={t("Shown at the bottom of the product page under “Frequently bought together”.")}
            items={form.relatedProducts}
            onChange={(next) => set("relatedProducts", next)}
          />
          <LinkedProductsPanel
            title={t("Cross-sell suggestions")}
            description={t("Shown at the bottom of the product page, below related products, as extra suggestions.")}
            items={form.crossSellProducts}
            onChange={(next) => set("crossSellProducts", next)}
          />
          <Section title={t("Attached documents")} description={t("For example user manuals, certificates (PDF).")}>
            <DocumentsFields form={form} set={set} files={files} setFiles={setFiles} />
          </Section>
          <Section title={t("Search engine optimization (SEO)")}>
            <SeoFields form={form} set={set} />
          </Section>
        </div>

        <div className="grid content-start gap-6">
          <Section title={t("Status")}>
            <StatusFields form={form} set={set} />
          </Section>
          <Section title={t("Classification")}>
            <OrganizeFields form={form} set={set} />
          </Section>
          <Section title={t("Inventory")}>
            <InventoryFields form={form} set={set} />
          </Section>
        </div>
      </div>
    </DialogForm>
  )
}
