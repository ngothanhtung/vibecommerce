<script setup lang="ts">
defineOptions({ inheritAttrs: false });
/** A labelled input read with formValues(); other attributes (required, autocomplete, minlength…) go to the input, `class` to the whole. */
defineProps<{ label: string; name: string; type?: string; value?: string | null }>();
const id = useId();
const attrs = useAttrs();
const inputAttrs = () => Object.fromEntries(Object.entries(attrs).filter(([name]) => name !== "class"));
</script>

<template>
  <div :class="attrs.class">
    <label class="label" :for="id">{{ label }}</label>
    <input :id="id" :name="name" :type="type ?? 'text'" class="input" :value="value ?? ''" v-bind="inputAttrs()" />
    <slot />
  </div>
</template>
