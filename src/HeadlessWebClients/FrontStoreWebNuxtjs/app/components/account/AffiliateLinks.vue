<script setup lang="ts">
/** The home page link and a builder for a link to any page of this store. */
const props = defineProps<{ parameter: string; value: string; homeQr: string }>();
const { t } = useI18n();
// This site's own origin, known in the browser only.
const origin = ref("");
onMounted(() => (origin.value = window.location.origin));

function build(raw: string) {
  const url = URL.parse(raw.trim() || "/", origin.value);
  if (!url || url.origin !== origin.value) return null;
  url.searchParams.delete(props.parameter === "affiliate" ? "affiliateid" : "affiliate");
  url.searchParams.set(props.parameter, props.value);
  return url.toString();
}
const home = computed(() => (origin.value ? (build("/") ?? "") : ""));
const input = ref("");
const built = ref<string | null>(null);
const invalid = ref(false);
function create() {
  built.value = build(input.value);
  invalid.value = built.value === null;
}
const selectAll = (e: Event) => (e.target as HTMLInputElement).select();
</script>

<template>
  <div class="card space-y-4 p-6">
    <h3 class="font-sans text-base font-semibold">{{ t("Link giới thiệu của bạn") }}</h3>
    <div>
      <label class="label" for="aff-home">{{ t("Trang chủ") }}</label>
      <div class="flex gap-2">
        <input id="aff-home" class="input font-mono" readonly :value="home" @focus="selectAll" />
        <CopyButton :value="home" />
        <QrPopover :src="homeQr" :name="`qr-${value}`" />
      </div>
    </div>
    <form @submit.prevent="create">
      <label class="label" for="aff-url">{{ t("Link tới trang bất kỳ của cửa hàng") }}</label>
      <div class="flex gap-2">
        <input id="aff-url" v-model="input" class="input" :placeholder="t('Dán địa chỉ trang sản phẩm hoặc danh mục')" />
        <button type="submit" class="btn-outline shrink-0">{{ t("Tạo link") }}</button>
      </div>
      <p v-if="invalid" class="mt-2 text-sm text-danger">{{ t("Hãy dùng địa chỉ một trang của cửa hàng này.") }}</p>
      <div v-if="built" class="mt-3 flex gap-2">
        <input class="input font-mono" readonly :value="built" :aria-label="t('Link giới thiệu')" @focus="selectAll" />
        <CopyButton :value="built" />
      </div>
    </form>
  </div>
</template>
