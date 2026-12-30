import withNuxt from "./.nuxt/eslint.config.mjs";

export default withNuxt({
  rules: {
    // Editor HTML is sanitised by the back office on save.
    "vue/no-v-html": "off",
    "vue/html-self-closing": "off",
    "vue/require-default-prop": "off",
    "vue/multi-word-component-names": "off",
  },
});
