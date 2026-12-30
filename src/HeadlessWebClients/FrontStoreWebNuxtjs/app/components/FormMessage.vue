<script setup lang="ts">
import type { FormMessage } from "~/composables/useTask";

defineProps<{ message: FormMessage }>();
</script>

<template>
  <p v-if="message" :class="message.ok ? 'alert-success' : 'alert-error'" :role="message.ok ? 'status' : 'alert'">{{ message.text }}</p>
</template>
