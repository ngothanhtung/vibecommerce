<script setup lang="ts">
defineProps<{ values?: { payoutBankName: string | null; payoutAccountNumber: string | null; payoutAccountHolder: string | null } }>();
const { t } = useI18n();
</script>

<template>
  <div class="grid gap-4 sm:grid-cols-3">
    <TextField :label="t('Bank')" name="payoutBankName" maxlength="450" :value="values?.payoutBankName" />
    <TextField :label="t('Account number')" name="payoutAccountNumber" maxlength="450" :value="values?.payoutAccountNumber" />
    <TextField :label="t('Account holder')" name="payoutAccountHolder" maxlength="450" :value="values?.payoutAccountHolder" />
  </div>
</template>
