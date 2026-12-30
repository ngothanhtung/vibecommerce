import Image from "next/image";
import Link from "next/link";
import { ChevronDown, Heart, ShoppingBag, User } from "lucide-react";
import { getCurrency, getStoreInfo, storeApi } from "@/lib/api";
import { isSignedIn } from "@/lib/auth";
import { getCategoryTree } from "@/lib/catalog";
import { getT } from "@/lib/server-i18n";
import { SITE_NAME } from "@/lib/site-name";
import { logoOf } from "@/lib/theme";
import type { Cart } from "@/lib/types";
import { CurrencySwitcher } from "./currency-switcher";
import { LanguageSwitcher } from "./language-switcher";
import { MobileMenu } from "./mobile-menu";
import { SearchBox } from "./search-box";

async function cartCount() {
  try {
    return (await storeApi<Cart>("/cart")).itemCount;
  } catch {
    return 0;
  }
}

export async function SiteHeader() {
  const [{ t, culture }, tree, store, currency, signedIn, count] = await Promise.all([
    getT(),
    getCategoryTree(),
    getStoreInfo(),
    getCurrency(),
    isSignedIn(),
    cartCount(),
  ]);
  const menu = tree.filter((c) => c.includeInMenu);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/90 backdrop-blur">
      <div className="container-page flex min-h-16 items-center gap-4">
        <MobileMenu categories={menu} signedIn={signedIn} />
        <Link href="/" className="flex shrink-0 items-center gap-2 font-display text-2xl font-semibold tracking-tight text-brand">
          <Image src={logoOf(store)} alt="" width={32} height={32} className="hidden sm:block" />
          {SITE_NAME}
        </Link>

        <nav className="ml-2 hidden min-w-0 flex-wrap items-center xl:flex" aria-label={t("Danh mục")}>
          {menu.map((c) => (
            <div key={c.id} className="group relative">
              <Link
                href={`/${c.slug}`}
                className="flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 hover:text-ink"
              >
                {c.name}
                {c.children.length > 0 && <ChevronDown className="size-3.5 opacity-60" />}
              </Link>
              {c.children.length > 0 && (
                <div className="invisible absolute left-0 top-full z-50 min-w-52 pt-2 opacity-0 transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
                  <div className="card p-2 shadow-lg">
                    {c.children.map((child) => (
                      <Link key={child.id} href={`/${child.slug}`} className="block rounded-lg px-3 py-2 text-sm hover:bg-stone-100">
                        {child.name}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </nav>

        {/* The search box gives way to the menu first: category names differ in length per language. */}
        <div className="flex flex-1 items-center justify-end gap-1">
          <SearchBox className="hidden min-w-32 max-w-64 flex-1 md:block" />
          {store.cultures.length > 1 && <LanguageSwitcher cultures={store.cultures} current={culture} />}
          {store.currencies.length > 1 && <CurrencySwitcher codes={store.currencies.map((c) => c.code)} current={currency.code} />}
          <Link href={signedIn ? "/account" : "/login"} className="btn-ghost hidden sm:inline-flex" aria-label={t("Tài khoản")}>
            <User className="size-5" />
          </Link>
          <Link href="/wishlist" className="btn-ghost hidden sm:inline-flex" aria-label={t("Yêu thích")}>
            <Heart className="size-5" />
          </Link>
          <Link href="/cart" className="btn-ghost relative" aria-label={t("Giỏ hàng")}>
            <ShoppingBag className="size-5" />
            {count > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex size-5 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-white">
                {count > 99 ? "99+" : count}
              </span>
            )}
          </Link>
        </div>
      </div>
      <div className="container-page pb-3 md:hidden">
        <SearchBox />
      </div>
    </header>
  );
}
