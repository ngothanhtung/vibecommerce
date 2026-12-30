<script setup lang="ts">
import { localizeHtml } from "#shared/utils/locale";

/** HTML written in the back office editors, sanitised by the API on save; its links get the language of the page. */
const props = defineProps<{ html: string | null | undefined }>();
const { prefix } = useI18n();
const content = computed(() => localizeHtml(props.html, prefix));
</script>

<template>
  <div class="rich-text" v-html="content" />
</template>
