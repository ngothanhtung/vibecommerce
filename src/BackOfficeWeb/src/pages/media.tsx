import { useEffect, useState, type FormEvent } from "react"
import { Link, useNavigate, useParams } from "react-router"
import { EyeIcon, ScalingIcon } from "lucide-react"
import { toast } from "sonner"
import { EmptyState, Field, PageHeader, Section } from "@/components/common"
import { DialogForm, DialogLoading, useRouteDialog } from "@/components/form-dialog"
import { Lightbox, type LightboxItem } from "@/components/lightbox"
import { MediaBrowser } from "@/components/media-library"
import { NumberInput } from "@/components/number-input"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { formatDateTime } from "@/lib/format"
import { t } from "@/lib/i18n"
import {
  formatFileSize,
  loadImage,
  MEDIA_SOURCES,
  MEDIA_USAGE_KINDS,
  resizedCopy,
  uploadMedia,
  useDeleteMedia,
  useMediaItem,
  useMediaUsages,
  useUpdateMedia,
  type MediaItem,
  type MediaUsage,
} from "@/lib/media"
import { useCan } from "@/lib/session"
import { useQueryClient } from "@tanstack/react-query"

/** "CMS > Thư viện ảnh": images inserted through the rich-text editors. Renaming, smaller copies and deleting need `media.manage`. */
export function MediaLibraryPage() {
  const can = useCan()
  const navigate = useNavigate()
  const manage = can("media.manage")
  const [deleting, setDeleting] = useState<MediaItem | null>(null)

  return (
    <>
      <PageHeader
        title={t("Image gallery")}
        description={t("Images inserted into content (product descriptions, pages, news, widgets…) through the editor. Product photos, category images and banners are managed on their own record.")}
      />
      <MediaBrowser mode="manage" uploadSource="library" onEdit={manage ? (item) => navigate(`/media/${item.id}`) : undefined} onDelete={manage ? setDeleting : undefined} />
      <MediaDeleteDialog item={deleting} onClose={() => setDeleting(null)} />
    </>
  )
}

function UsageList({ usages }: { usages: MediaUsage[] }) {
  return (
    <ul className="grid gap-1.5 text-sm">
      {usages.map((usage, index) => {
        const kind = MEDIA_USAGE_KINDS[usage.kind]
        const href = kind?.href?.(usage.id)
        return (
          <li key={`${usage.kind}-${usage.id}-${index}`} className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-muted-foreground">{kind?.label ?? usage.kind}:</span>
            {href ? (
              <Link to={href} className="font-medium underline-offset-4 hover:underline">
                {usage.title}
              </Link>
            ) : (
              <span className="font-medium">{usage.title}</span>
            )}
            {usage.deleted ? <span className="text-xs text-muted-foreground">{t("(deleted, can be restored)")}</span> : null}
          </li>
        )
      })}
    </ul>
  )
}

/** Deleting checks where the image is used first: a used image cannot be deleted (the server refuses too). */
function MediaDeleteDialog({ item, onClose }: { item: MediaItem | null; onClose: () => void }) {
  const usages = useMediaUsages(item?.id)
  const remove = useDeleteMedia()
  const used = (usages.data?.length ?? 0) > 0

  return (
    <AlertDialog open={!!item} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("Delete image “{0}”?", [item?.title ?? ""])}</AlertDialogTitle>
          <AlertDialogDescription>
            {usages.isLoading
              ? t("Checking where the image is used…")
              : used
                ? t("The image is used in the {0} place(s) below. Remove it from that content before deleting it.", [usages.data?.length ?? 0])
                : t("The image is not used anywhere. Its file will be deleted from the server and cannot be restored.")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {usages.isLoading ? <Skeleton className="h-10 w-full" /> : used ? <UsageList usages={usages.data ?? []} /> : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={remove.isPending}>{used ? t("Close") : t("Cancel")}</AlertDialogCancel>
          {used ? null : (
            <Button
              variant="destructive"
              disabled={usages.isLoading || remove.isPending || !item}
              onClick={() =>
                item &&
                remove.mutate(item.id, {
                  onSuccess: () => {
                    toast.success(t("Deleted image “{0}”", [item.title]))
                    onClose()
                  },
                })
              }
            >
              {remove.isPending ? t("Deleting…") : t("Delete image")}
            </Button>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** `/media/:id`: name, alt text, details, where it is used, and a smaller copy at a chosen width (a new image; the original stays). */
export function MediaEditPage() {
  const { id } = useParams()
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const item = useMediaItem(Number(id))
  const usages = useMediaUsages(Number(id))
  const update = useUpdateMedia()
  const [draft, setDraft] = useState<{ title: string; alt: string } | null>(null)
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  const [width, setWidth] = useState<number | null>(null)
  const [resizing, setResizing] = useState(false)
  const [preview, setPreview] = useState<LightboxItem | null>(null)

  const data = item.data
  useEffect(() => {
    if (!data) return
    let cancelled = false
    loadImage(data.url)
      .then((img) => !cancelled && setSize({ width: img.naturalWidth, height: img.naturalHeight }))
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [data])

  if (!data) return <DialogLoading title={t("Edit image")} error={item.error} />

  const value = draft ?? { title: data.title, alt: data.alt ?? "" }
  const canResize = !!size && !!width && width >= 16 && width < size.width
  const openPreview = () => setPreview({ src: data.url, title: value.title || data.title, alt: value.alt, description: formatFileSize(data.fileSize) })

  const makeCopy = async () => {
    if (!width) return
    setResizing(true)
    try {
      const file = await resizedCopy(data, width)
      const [copy] = await uploadMedia({ files: [file], source: data.source })
      await queryClient.invalidateQueries({ queryKey: ["media"] })
      toast.success(t("Created smaller copy “{0}”, {1}px wide.", [copy.title, width]))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Could not create the smaller copy."))
    } finally {
      setResizing(false)
    }
  }

  return (
    <DialogForm
      title={t("Edit image")}
      description={data.title}
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        update.mutate(
          { id: data.id, title: value.title.trim(), alt: value.alt.trim() },
          {
            onSuccess: () => {
              toast.success(t("Saved image “{0}”", [value.title.trim()]))
              close()
            },
          }
        )
      }}
      submitting={update.isPending}
      submitDisabled={!value.title.trim()}
    >
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="grid gap-2">
          <button type="button" className="block cursor-zoom-in overflow-hidden rounded-lg border bg-muted/40" aria-label={t("View image {0}", [data.title])} onClick={openPreview}>
            <img src={data.url} alt={value.alt || value.title} className="max-h-96 w-full object-contain" />
          </button>
          <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={openPreview}>
            <EyeIcon />
            {t("View image")}
          </Button>
          <Lightbox image={preview} onClose={() => setPreview(null)} />
        </div>
        <div className="grid content-start gap-4">
          <Section title={t("Information")}>
            <Field label={t("Image name")} htmlFor="m-title" required>
              <Input id="m-title" value={value.title} maxLength={450} onChange={(e) => setDraft({ ...value, title: e.target.value })} />
            </Field>
            <Field label={t("Alt text")} htmlFor="m-alt" hint={t("Written into the alt attribute when the image is inserted: helps screen reader users and SEO. Images inserted earlier keep their old alt text.")}>
              <Input id="m-alt" value={value.alt} maxLength={450} onChange={(e) => setDraft({ ...value, alt: e.target.value })} />
            </Field>
            <Field label={t("Size")}>
              <span className="text-sm">
                {size ? `${size.width} × ${size.height} px · ` : ""}
                {formatFileSize(data.fileSize)}
              </span>
            </Field>
            <Field label={t("Source")}>
              <span className="text-sm">{MEDIA_SOURCES[data.source] ?? data.source}</span>
            </Field>
            <Field label={t("Original file")}>
              <span className="text-sm break-all">{data.originalName || data.fileName}</span>
            </Field>
            <Field label={t("Slug")}>
              <code className="text-xs break-all">{data.url}</code>
            </Field>
            <Field label={t("Uploaded")}>
              <span className="text-sm">{[formatDateTime(data.createdOn), data.createdByName].filter(Boolean).join(" · ")}</span>
            </Field>
          </Section>

          <Section title={t("Create smaller copy")} description={t("Creates a new, narrower image (height keeps the ratio) in the same source. The original stays as it is.")}>
            <Field label={t("Width (px)")} htmlFor="m-width" hint={size ? t("Smaller than the original width of {0}px.", [size.width]) : undefined}>
              <div className="flex flex-wrap items-center gap-2">
                <NumberInput id="m-width" className="w-32" decimals={0} grouping={false} min={16} max={size ? size.width - 1 : undefined} value={width} onValueChange={setWidth} />
                <Button type="button" variant="outline" disabled={!canResize || resizing} onClick={() => void makeCopy()}>
                  <ScalingIcon />
                  {resizing ? t("Creating…") : t("Create smaller copy")}
                </Button>
              </div>
            </Field>
          </Section>

          <Section title={t("Where it is used")}>
            {usages.isLoading ? (
              <Skeleton className="h-10 w-full" />
            ) : usages.data?.length ? (
              <UsageList usages={usages.data} />
            ) : (
              <EmptyState title={t("Not used anywhere")} description={t("This image can be deleted from the library.")} />
            )}
          </Section>
        </div>
      </div>
    </DialogForm>
  )
}
