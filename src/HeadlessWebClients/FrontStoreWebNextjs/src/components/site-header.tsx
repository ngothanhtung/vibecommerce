import Image from "next/image";
import { cookies } from "next/headers";
import { ChevronDown, Heart, ShoppingBag, User } from "lucide-react";
import { Suspense } from "react";
import Link from "@/components/link";
import { storeApi } from "@/lib/api";
import { isSignedIn } from "@/lib/auth";
import { getCategoryTree } from "@/lib/catalog";
import { prefixOf } from "@/lib/locale";
import { getCurrency } from "@/lib/public-data";
import { getT } from "@/lib/server-i18n";
import { getStoreInfo } from "@/lib/shared-data";
import { SITE_NAME } from "@/lib/site-name";
import { COOKIE } from "@/lib/session-cookies";
import { logoOf } from "@/lib/theme";
import type { Cart } from "@/lib/types";
import { CurrencySwitcher } from "./currency-switcher";
import { LanguageSwitcher } from "./language-switcher";
import { MobileMenu } from "./mobile-menu";
import { OwnPrices } from "./own-prices";
import { SearchBox } from "./search-box";

/** The shopper's own part of the header, sent after the static page. */
async function CartBadge() {
  const jar = await cookies();
  // Nobody yet: nothing to ask the API.
  if (!jar.has(COOKIE.access) && !jar.has(COOKIE.guest)) return null;
  const count = await storeApi<Cart>("/cart").then((cart) => cart.itemCount, () => 0);
  return count > 0 ? (
    <span className="absolute -right-0.5 -top-0.5 flex size-5 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-white">
      {count > 99 ? "99+" : count}
    </span>
  ) : null;
}

/** Product prices of the static page become the shopper's own, once they are signed in. */
async function ShopperPrices({ culture, currency }: { culture: string; currency: string }) {
  return (await isSignedIn()) ? <OwnPrices culture={culture} currency={currency} /> : null;
}

export async function SiteHeader() {
  const [{ t, culture }, tree, store, currency] = await Promise.all([
    getT(),
    getCategoryTree(),
    getStoreInfo(),
    getCurrency(),
  ]);
  const menu = tree.filter((c) => c.includeInMenu);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/90 backdrop-blur">
      <div className="container-page flex min-h-16 items-center gap-4">
        <MobileMenu categories={menu} />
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
          {store.cultures.length > 1 && <LanguageSwitcher languages={store.cultures.map((c) => ({ id: c.id, name: c.name, prefix: prefixOf(c.id, store) }))} current={culture} />}
          {store.currencies.length > 1 && <CurrencySwitcher codes={store.currencies.map((c) => c.code)} current={currency.code} />}
          <Link href="/account" className="btn-ghost hidden sm:inline-flex" aria-label={t("Tài khoản")}>
            <User className="size-5" />
          </Link>
          <Link href="/wishlist" className="btn-ghost hidden sm:inline-flex" aria-label={t("Yêu thích")}>
            <Heart className="size-5" />
          </Link>
          <Link href="/cart" className="btn-ghost relative" aria-label={t("Giỏ hàng")}>
            <ShoppingBag className="size-5" />
            <Suspense>
              <CartBadge />
            </Suspense>
          </Link>
        </div>
      </div>
      <div className="container-page pb-3 md:hidden">
        <SearchBox />
      </div>
      <Suspense>
        <ShopperPrices culture={culture} currency={currency.code} />
      </Suspense>
    </header>
  );
}
