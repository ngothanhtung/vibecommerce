<script setup lang="ts">
import { Trash2 } from "@lucide/vue";
import type { ShortLinkRow } from "#shared/types/pages";
import { formatDate } from "#shared/utils/format";

/** Short links /go/{code} with their QR codes: create (a page of this store), copy, delete. */
defineProps<{ links: ShortLinkRow[] }>();
const emit = defineEmits<{ changed: [] }>();
const { t, culture } = useI18n();
const { call } = useApi();
const { pending, run } = useTask();
const { timeZone } = useLayoutData().value.store;
const message = ref<FormMessage>(null);
const created = ref<string | null>(null);

function create(e: Event) {
  const form = e.currentTarget as HTMLFormElement;
  const { url: raw = "", name, source } = formValues(form);
  // Only pages of this store; the API gets the path (it never trusts another host).
  const url = URL.parse(raw.trim() || "/", window.location.origin);
  if (url?.origin !== window.location.origin) {
    message.value = { ok: false, text: t("Use the address of a page of this store.") };
    return;
  }
  void run(async () => {
    const result = await call<{ code: string }>("/api/shop/me/affiliate/short-links", { body: { url: url.pathname + url.search + url.hash, name, source } });
    if (!result.ok) {
      message.value = { ok: false, text: result.error };
      return;
    }
    form.reset();
    created.value = result.data.code;
    message.value = { ok: true, text: t("Your short link is ready: copy it or download its QR code below.") };
    emit("changed");
  });
}

function remove(id: number) {
  if (!window.confirm(t("Delete this short link? Shared copies will lead to the home page."))) return;
  void run(async () => {
    const result = await call(`/api/shop/me/affiliate/short-links/${id}`, { method: "DELETE" });
    message.value = result.ok ? null : { ok: false, text: result.error };
    if (result.ok) emit("changed");
  });
}
</script>

<template>
  <div id="short-links" class="card space-y-4 p-6">
    <div>
      <h3 class="font-sans text-base font-semibold">{{ t("Short links and QR codes") }}</h3>
      <p class="mt-1 text-sm text-muted">
        {{ t("Short links are easy to share in posts, videos and on print. Give each post its own link to see which one brings visits.") }}
      </p>
    </div>
    <form class="grid gap-4 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end" method="post" @submit.prevent="create">
      <TextField :label="t('Store page')" name="url" maxlength="2000" :placeholder="t('Paste the address of a product or category page')" />
      <TextField :label="t('Name (optional)')" name="name" maxlength="200" :placeholder="t('Facebook post 12/12')" />
      <TextField :label="t('Source (optional)')" name="source" maxlength="100" placeholder="facebook" />
      <SubmitButton :pending="pending" class="py-2.5">{{ t("Create short link") }}</SubmitButton>
    </form>
    <FormMessage :message="message" />
    <div v-if="links.length > 0" class="overflow-x-auto">
      <table class="w-full text-sm">
        <thead class="border-b border-line text-left text-muted">
          <tr>
            <th class="py-3 pr-4 font-medium">{{ t("Short link") }}</th>
            <th class="py-3 pr-4 font-medium">{{ t("Target page") }}</th>
            <th class="py-3 pr-4 text-right font-medium">{{ t("Opens") }}</th>
            <th class="py-3 font-medium"><span class="sr-only">{{ t("Actions") }}</span></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-line">
          <tr v-for="link in links" :key="link.id" class="align-top" :class="{ 'bg-stone-50': link.code === created }">
            <td class="py-3 pr-4">
              <span class="font-mono">{{ link.url.replace(/^https?:\/\//, "") }}</span>
              <span v-if="link.name" class="block text-muted">{{ link.name }}</span>
            </td>
            <td class="max-w-64 py-3 pr-4">
              <span class="block truncate font-mono" :title="link.path">{{ link.path }}</span>
              <span v-if="link.source" class="block text-muted">utm_source={{ link.source }}</span>
            </td>
            <td class="whitespace-nowrap py-3 pr-4 text-right">
              {{ link.clicks }}
              <span v-if="link.lastClickedOn" class="block text-muted">{{ t("Last opened {0}", formatDate(link.lastClickedOn, culture, timeZone)) }}</span>
            </td>
            <td class="py-3">
              <div class="flex justify-end gap-2">
                <CopyButton :value="link.url" />
                <QrPopover :src="link.qr" :name="`qr-${link.code}`" />
                <button type="button" class="btn-ghost shrink-0 text-danger" :title="t('Remove')" :aria-label="t('Remove')" :disabled="pending" @click="remove(link.id)"><Trash2 class="size-4" /></button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
