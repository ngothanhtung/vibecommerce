<script setup lang="ts">
import { MapPin, Pencil, Plus, Star, Trash2 } from "@lucide/vue";
import type { ActionResult, Country, SavedAddress } from "#shared/types/store";
import { addressLine } from "#shared/utils/format";
import type { AddressDraft } from "~/utils/addresses";

const { t } = useI18n();
const { get, call } = useApi();
const { pending, run } = useTask();
usePageSeo({ title: t("Sổ địa chỉ"), index: false });
const [{ data: addresses, refresh }, { data: countries }] = await Promise.all([
  usePageData("addresses", () => get<SavedAddress[]>("/api/shop/me/addresses")),
  usePageData("countries", () => get<Country[]>("/api/store/countries")),
]);

const editing = ref<{ id: number | null; draft: AddressDraft } | null>(null);
const error = ref<string | null>(null);

const change = (request: () => Promise<ActionResult<unknown>>) =>
  run(async () => {
    error.value = null;
    const result = await request();
    if (!result.ok) {
      error.value = result.error;
      return;
    }
    editing.value = null;
    await refresh();
  });

function save() {
  const { id, draft } = editing.value!;
  if (!isAddressComplete(draft, countries.value ?? [])) {
    error.value = t("Vui lòng nhập đầy đủ địa chỉ.");
    return;
  }
  void change(() => (id ? call(`/api/shop/me/addresses/${id}`, { method: "PUT", body: draft }) : call("/api/shop/me/addresses", { body: draft })));
}

function remove(id: number) {
  if (window.confirm(t("Xoá địa chỉ này?"))) void change(() => call(`/api/shop/me/addresses/${id}`, { method: "DELETE" }));
}
</script>

<template>
  <section>
    <div class="mb-6 flex items-center justify-between">
      <h2 class="font-sans text-lg font-semibold">{{ t("Sổ địa chỉ") }}</h2>
      <button v-if="!editing" type="button" class="btn-outline" @click="editing = { id: null, draft: emptyAddress(countries ?? []) }"><Plus class="size-4" /> {{ t("Thêm địa chỉ") }}</button>
    </div>

    <p v-if="error" class="alert-error mb-4" role="alert">{{ error }}</p>

    <form v-if="editing" class="card mb-6 p-6" method="post" @submit.prevent="save">
      <h3 class="mb-5 font-sans text-base font-semibold">{{ editing.id ? t("Sửa địa chỉ") : t("Địa chỉ mới") }}</h3>
      <AddressFields v-model="editing.draft" :countries="countries ?? []" />
      <div class="mt-6 flex gap-3">
        <SubmitButton :pending="pending">{{ t("Lưu địa chỉ") }}</SubmitButton>
        <button type="button" class="btn-ghost" @click="editing = null">{{ t("Huỷ") }}</button>
      </div>
    </form>

    <div v-if="!addresses?.length && !editing" class="card flex flex-col items-center gap-3 px-6 py-16 text-center text-muted">
      <MapPin class="size-10 text-stone-300" />
      <p>{{ t("Bạn chưa lưu địa chỉ nào.") }}</p>
    </div>
    <ul v-else class="grid gap-4 sm:grid-cols-2" :class="{ 'opacity-60': pending }">
      <li v-for="a in addresses" :key="a.id" class="card flex flex-col p-5 text-sm" :class="{ 'border-brand': a.isDefaultShipping }">
        <p class="flex items-center gap-2 font-medium">
          {{ a.contactName }}
          <span v-if="a.isDefaultShipping" class="rounded-full bg-brand-soft px-2 py-0.5 text-xs text-brand">{{ t("Mặc định") }}</span>
        </p>
        <p class="mt-1 text-muted">{{ a.phone }}</p>
        <p class="mt-1 text-muted">{{ addressLine(a) }}</p>
        <div class="mt-4 flex flex-wrap gap-1 border-t border-line pt-3">
          <button type="button" class="btn-ghost px-2 py-1.5 text-xs" @click="editing = { id: a.id, draft: addressDraft(a) }"><Pencil class="size-3.5" /> {{ t("Sửa") }}</button>
          <button v-if="!a.isDefaultShipping" type="button" class="btn-ghost px-2 py-1.5 text-xs" @click="change(() => call(`/api/shop/me/addresses/${a.id}/default`))">
            <Star class="size-3.5" /> {{ t("Đặt mặc định") }}
          </button>
          <button type="button" class="btn-ghost px-2 py-1.5 text-xs text-danger" @click="remove(a.id)"><Trash2 class="size-3.5" /> {{ t("Xoá") }}</button>
        </div>
      </li>
    </ul>
  </section>
</template>
