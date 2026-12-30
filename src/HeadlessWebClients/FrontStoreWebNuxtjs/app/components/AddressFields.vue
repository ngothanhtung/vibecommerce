<script setup lang="ts">
import type { Country } from "#shared/types/store";
import type { AddressDraft } from "~/utils/addresses";

const props = defineProps<{ countries: Country[] }>();
const address = defineModel<AddressDraft>({ required: true });
const { t } = useI18n();
const id = useId();

const country = computed(() => props.countries.find((c) => c.id === address.value.countryId));
const states = useRegions(() => (address.value.countryId ? `countries/${address.value.countryId}/states-provinces` : null));
const districts = useRegions(() => (country.value?.isDistrictEnabled && address.value.stateOrProvinceId ? `states-provinces/${address.value.stateOrProvinceId}/districts` : null));

// Written in place: the browser fills in several fields at once, before a new object would have come back from the parent.
const set = (changes: Partial<AddressDraft>) => Object.assign(address.value, changes);
const text = (e: Event) => (e.target as HTMLInputElement | HTMLSelectElement).value;
const number = (e: Event) => Number(text(e)) || null;
</script>

<template>
  <div class="grid gap-4 sm:grid-cols-2">
    <div>
      <label class="label" :for="`${id}-name`">{{ t("Họ tên người nhận") }}</label>
      <input :id="`${id}-name`" class="input" required autocomplete="name" :value="address.contactName" @input="set({ contactName: text($event) })" />
    </div>
    <div>
      <label class="label" :for="`${id}-phone`">{{ t("Số điện thoại") }}</label>
      <input :id="`${id}-phone`" class="input" required type="tel" autocomplete="tel" :value="address.phone" @input="set({ phone: text($event) })" />
    </div>
    <div class="sm:col-span-2">
      <label class="label" :for="`${id}-line1`">{{ t("Địa chỉ") }}</label>
      <input
        :id="`${id}-line1`"
        class="input"
        required
        autocomplete="address-line1"
        :placeholder="t('Số nhà, tên đường')"
        :value="address.addressLine1"
        @input="set({ addressLine1: text($event) })"
      />
    </div>
    <div v-if="countries.length > 1">
      <label class="label" :for="`${id}-country`">{{ t("Quốc gia") }}</label>
      <select :id="`${id}-country`" class="input" :value="address.countryId" @change="set({ countryId: text($event), stateOrProvinceId: null, districtId: null })">
        <option v-for="c in countries" :key="c.id" :value="c.id">{{ c.name }}</option>
      </select>
    </div>
    <div>
      <label class="label" :for="`${id}-state`">{{ t("Tỉnh / thành phố") }}</label>
      <select :id="`${id}-state`" class="input" required :value="address.stateOrProvinceId ?? ''" @change="set({ stateOrProvinceId: number($event), districtId: null })">
        <option value="">{{ t("Chọn…") }}</option>
        <option v-for="s in states" :key="s.id" :value="s.id">{{ s.name }}</option>
      </select>
    </div>
    <div v-if="country?.isDistrictEnabled">
      <label class="label" :for="`${id}-district`">{{ t("Phường / xã") }}</label>
      <select
        :id="`${id}-district`"
        class="input"
        required
        :disabled="!address.stateOrProvinceId"
        :value="address.districtId ?? ''"
        @change="set({ districtId: number($event) })"
      >
        <option value="">{{ t("Chọn…") }}</option>
        <option v-for="d in districts" :key="d.id" :value="d.id">{{ d.name }}</option>
      </select>
    </div>
    <div v-if="country?.isCityEnabled">
      <label class="label" :for="`${id}-city`">{{ t("Thành phố") }}</label>
      <input :id="`${id}-city`" class="input" autocomplete="address-level2" :value="address.city" @input="set({ city: text($event) })" />
    </div>
    <div v-if="country?.isZipCodeEnabled">
      <label class="label" :for="`${id}-zip`">{{ t("Mã bưu chính") }}</label>
      <input :id="`${id}-zip`" class="input" autocomplete="postal-code" :value="address.zipCode" @input="set({ zipCode: text($event) })" />
    </div>
  </div>
</template>
