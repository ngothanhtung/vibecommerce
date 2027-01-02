import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { DatabaseIcon } from "lucide-react"
import { Controller, useForm } from "react-hook-form"
import { toast } from "sonner"
import { z } from "zod"
import { ErrorState, Field, PageHeader, Section, SelectInput } from "@/components/common"
import { ConfirmAction } from "@/components/confirm"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { api } from "@/lib/api"
import { useSession } from "@/lib/session"
import { t } from "@/lib/i18n"

export const SAMPLE_LABELS: Record<string, string> = {
  GreenStore: t("Fruit and vegetables (Green Store)"),
  FashionStore: t("Fashion (Fashion Store)"),
  BeautyStore: t("Cosmetics (Beauty Store)"),
  HomeStore: t("Furniture (Home Store)"),
  ElectroStore: t("Appliances and electronics (Electro Store)"),
  Restaurant: t("Restaurant (Quán Mộc)"),
}

const schema = z.object({ industry: z.string().min(1, t("Choose a data set.")) })
type Values = z.infer<typeof schema>

export default function SampleDataPage() {
  const session = useSession()
  const queryClient = useQueryClient()
  const sets = useQuery({ queryKey: ["sample-data"], queryFn: () => api<{ industries: string[] }>("/api/sample-data") })
  const form = useForm<Values>({ resolver: zodResolver(schema), values: { industry: sets.data?.industries.includes("GreenStore") ? "GreenStore" : (sets.data?.industries[0] ?? "") } })
  const reset = useMutation({
    mutationFn: (values: Values) => api("/api/sample-data/reset", { method: "POST", json: values }),
    onSuccess: () => {
      queryClient.invalidateQueries()
      toast.success(t("Sample data loaded."))
    },
  })

  return (
    <>
      <PageHeader
        title={t("Sample data")}
        description={t("Replaces all current categories, products, orders, customers and content with a sample store. Use it only on a test environment.")}
      />
      {sets.error ? <ErrorState error={sets.error} /> : null}
      <Section title={t("Load sample data")} description={t("Sample images are copied to the shared image folder, so the store shows them right after loading.")}>
        {sets.isPending ? (
          <Skeleton className="h-8 w-64" />
        ) : (
          <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => e.preventDefault()} noValidate>
            <Field label={t("Data set")} htmlFor="industry" error={form.formState.errors.industry?.message} className="w-full max-w-xs">
              <Controller
                control={form.control}
                name="industry"
                render={({ field }) => (
                  <SelectInput
                    id="industry"
                    className="w-full"
                    value={field.value}
                    onValueChange={field.onChange}
                    options={(sets.data?.industries ?? []).map((name) => ({ value: name, label: SAMPLE_LABELS[name] ?? name }))}
                  />
                )}
              />
            </Field>
            <ConfirmAction
              trigger={
                <Button type="button" variant="destructive" disabled={reset.isPending || !sets.data?.industries.length}>
                  <DatabaseIcon aria-hidden /> {reset.isPending ? t("Loading…") : t("Load sample data")}
                </Button>
              }
              title={t("Delete the current data?")}
              description={t("All products, categories, orders, customers and content will be deleted and replaced with sample data. This cannot be undone.")}
              confirmLabel={t("Delete and load sample data")}
              onConfirm={() => form.handleSubmit((values) => reset.mutateAsync(values))()}
            />
          </form>
        )}
        <p className="text-sm text-muted-foreground">
          {t("After loading, open")}{" "}
          <a className="underline underline-offset-4" href={session.storefrontUrl} target="_blank" rel="noreferrer">
            {t("store")}
          </a>{" "}
          {t("to see the result.")}
        </p>
        <p className="text-sm text-muted-foreground">{t("The sample content is in the store's default language: Vietnamese, English, Japanese or Korean; other languages get English. The other enabled languages come with translations.")}</p>
      </Section>
    </>
  )
}
