import type { AddressInput, Country, SavedAddress } from "#shared/types/store";

export type AddressDraft = Omit<AddressInput, "stateOrProvinceId"> & { stateOrProvinceId: number | null };

export function emptyAddress(countries: Country[]): AddressDraft {
  const country = countries.find((c) => c.id === "VN") ?? countries[0];
  return { contactName: "", phone: "", addressLine1: "", addressLine2: "", countryId: country?.id ?? "", stateOrProvinceId: null, districtId: null, city: "", zipCode: "" };
}

export function addressDraft(a: SavedAddress): AddressDraft {
  return {
    contactName: a.contactName ?? "",
    phone: a.phone ?? "",
    addressLine1: a.addressLine1 ?? "",
    addressLine2: a.addressLine2 ?? "",
    countryId: a.countryId,
    stateOrProvinceId: a.stateOrProvinceId,
    districtId: a.districtId,
    city: a.city ?? "",
    zipCode: a.zipCode ?? "",
  };
}

/** True when the draft has every field its country requires. */
export function isAddressComplete(a: AddressDraft, countries: Country[]): a is AddressInput {
  const country = countries.find((c) => c.id === a.countryId);
  return Boolean(
    a.contactName.trim() && a.phone.trim() && a.addressLine1.trim() && a.countryId && a.stateOrProvinceId && (!country?.isDistrictEnabled || a.districtId),
  );
}
