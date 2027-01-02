"use client";

import { Search } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useT } from "./i18n-provider";
import { useRouter } from "./link";

function SearchForm({ className, query = "" }: { className?: string; query?: string }) {
  const t = useT();
  const router = useRouter();

  return (
    <form
      role="search"
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const q = String(new FormData(e.currentTarget).get("q") ?? "").trim();
        if (q) router.push(`/search?q=${encodeURIComponent(q)}`);
      }}
    >
      <label className="relative block">
        <span className="sr-only">{t("Search")}</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <input
          name="q"
          type="search"
          defaultValue={query}
          placeholder={t("Search products…")}
          className="input rounded-full py-2 pl-9"
        />
      </label>
    </form>
  );
}

function CurrentSearchForm({ className }: { className?: string }) {
  return <SearchForm className={className} query={useSearchParams().get("q") ?? ""} />;
}

/** The static page has the empty box; what was searched for is filled in from the address. */
export function SearchBox({ className }: { className?: string }) {
  return (
    <Suspense fallback={<SearchForm className={className} />}>
      <CurrentSearchForm className={className} />
    </Suspense>
  );
}
