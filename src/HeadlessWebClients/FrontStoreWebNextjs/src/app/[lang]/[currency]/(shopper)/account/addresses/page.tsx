import type { Metadata } from "next";
import { storeApi } from "@/lib/api";
import { publicGet } from "@/lib/public-data";
import { getT } from "@/lib/server-i18n";
import type { Country, SavedAddress } from "@/lib/types";
import { AddressBook } from "./address-book";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Address book"), robots: { index: false } };
}

export default async function AddressesPage() {
  const [addresses, countries] = await Promise.all([storeApi<SavedAddress[]>("/me/addresses"), publicGet<Country[]>("/countries")]);
  return <AddressBook addresses={addresses} countries={countries} />;
}
