"use client";

import { SlidersHorizontal, X } from "lucide-react";
import { useState, useTransition } from "react";
import { formatMoney, type Currency } from "@/lib/format";
import type { Facet } from "@/lib/types";
import { useI18n, useT } from "./i18n-provider";
import { currentPath, useRouter } from "./link";

/** Writes changed query parameters to the URL (back to page 1). */
function useQueryUpdater() {
  const router = useRouter();
  const { prefix } = useI18n();
  const [pending, start] = useTransition();

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    next.delete("page");
    const path = currentPath(prefix);
    const qs = next.toString();
    start(() => router.push(qs ? `${path}?${qs}` : path, { scroll: false }));
  };
  return { update, pending };
}

export function SortSelect({ value }: { value?: string }) {
  const t = useT();
  const { update } = useQueryUpdater();

  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted">{t("Sort by")}</span>
      <select className="input w-auto py-2" value={value ?? "price-asc"} onChange={(e) => update({ sort: e.target.value === "price-asc" ? null : e.target.value })}>
        <option value="price-asc">{t("Price: low to high")}</option>
        <option value="price-desc">{t("Price: high to low")}</option>
        <option value="newest">{t("Newest")}</option>
        <option value="name">{t("Name A–Z")}</option>
      </select>
    </label>
  );
}

function FacetGroup({ title, name, facets, selected, onToggle }: { title: string; name: string; facets: Facet[]; selected: string[]; onToggle: (slug: string) => void }) {
  if (facets.length === 0) return null;
  return (
    <fieldset>
      <legend className="mb-3 text-sm font-semibold">{title}</legend>
      <div className="space-y-2">
        {facets.map((f) => (
          <label key={f.id} className="flex cursor-pointer items-center gap-2.5 text-sm text-stone-700">
            <input type="checkbox" name={name} className="size-4 accent-brand" checked={selected.includes(f.slug)} onChange={() => onToggle(f.slug)} />
            <span className="flex-1">{f.name}</span>
            <span className="text-xs text-muted">{f.count}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function ListingFilters({
  categories,
  brands,
  minPrice,
  maxPrice,
  currency,
  values,
}: {
  categories: Facet[];
  brands: Facet[];
  minPrice: number;
  maxPrice: number;
  currency: Currency;
  /** The filters in the address. */
  values: { categories?: string; brands?: string; minPrice?: number; maxPrice?: number };
}) {
  const t = useT();
  const { update, pending } = useQueryUpdater();
  const [open, setOpen] = useState(false);

  const list = (key: "categories" | "brands") => (values[key] ?? "").split(",").filter(Boolean);
  const toggle = (key: "categories" | "brands") => (slug: string) => {
    const current = list(key);
    const next = current.includes(slug) ? current.filter((s) => s !== slug) : [...current, slug];
    update({ [key]: next.join(",") || null });
  };
  const hasFilters = Object.values(values).some(Boolean);
  const money = (v: number) => formatMoney(v, currency);
  // The boxes are in the shown currency, the URL and the API in the store's.
  const shown = (key: "minPrice" | "maxPrice") => {
    const value = values[key];
    return value ? String(Number((value * currency.rate).toFixed(currency.decimals))) : "";
  };
  const typed = (value: FormDataEntryValue | null) => (Number(value) > 0 ? String(Number((Number(value) / currency.rate).toFixed(4))) : null);

  return (
    <div>
      <button type="button" className="btn-outline w-full lg:hidden" onClick={() => setOpen((v) => !v)}>
        <SlidersHorizontal className="size-4" /> {t("Filters")}
      </button>
      <div className={`${open ? "mt-4 block" : "hidden"} space-y-8 lg:block ${pending ? "opacity-60" : ""}`}>
        {hasFilters && (
          <button type="button" className="flex items-center gap-1 text-sm text-accent hover:underline" onClick={() => update({ categories: null, brands: null, minPrice: null, maxPrice: null })}>
            <X className="size-4" /> {t("Clear filters")}
          </button>
        )}
        <FacetGroup title={t("Categories")} name="categories" facets={categories} selected={list("categories")} onToggle={toggle("categories")} />
        <FacetGroup title={t("Brands")} name="brands" facets={brands} selected={list("brands")} onToggle={toggle("brands")} />
        {maxPrice > minPrice && (
          <form
            key={`${values.minPrice}-${values.maxPrice}-${currency.code}`}
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              update({ minPrice: typed(data.get("minPrice")), maxPrice: typed(data.get("maxPrice")) });
            }}
          >
            <p className="mb-1 text-sm font-semibold">{t("Price range")}</p>
            <p className="mb-3 text-xs text-muted">
              {money(minPrice)} – {money(maxPrice)}
            </p>
            <div className="flex items-center gap-2">
              <input name="minPrice" type="number" min={0} inputMode="decimal" placeholder={t("From")} step="any" defaultValue={shown("minPrice")} className="input px-2.5 py-2" />
              <span className="text-muted">–</span>
              <input name="maxPrice" type="number" min={0} inputMode="decimal" placeholder={t("To")} step="any" defaultValue={shown("maxPrice")} className="input px-2.5 py-2" />
            </div>
            <button type="submit" className="btn-outline mt-3 w-full py-2">
              {t("Apply")}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
