"use client";

import { Gift, Handshake, Heart, KeyRound, LogOut, MapPin, Package, Undo2, UserRound } from "lucide-react";
import { logout } from "@/app/actions/auth";
import { useI18n } from "@/components/i18n-provider";
import Link, { usePath } from "@/components/link";
import { localePath } from "@/lib/locale";

export function AccountNav() {
  const { t, prefix } = useI18n();
  const pathname = usePath();
  const links = [
    { href: "/account", label: t("Profile"), icon: UserRound, exact: true },
    { href: "/account/orders", label: t("My orders"), icon: Package },
    { href: "/account/returns", label: t("Return requests"), icon: Undo2 },
    { href: "/account/reward-points", label: t("Reward points"), icon: Gift },
    { href: "/account/affiliate", label: t("Affiliate program"), icon: Handshake },
    { href: "/account/addresses", label: t("Address book"), icon: MapPin },
    { href: "/wishlist", label: t("Wishlist"), icon: Heart },
    { href: "/account/password", label: t("Change password"), icon: KeyRound },
  ];

  // A full page load: Next.js keeps the last visited pages in memory, and those show the customer's data.
  const signOut = async () => {
    await logout();
    window.location.assign(localePath(prefix, "/"));
  };

  return (
    <nav className="flex gap-1 overflow-x-auto lg:flex-col">
      {links.map(({ href, label, icon: Icon, exact }) => {
        const active = exact ? pathname === href : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={`flex shrink-0 items-center gap-3 rounded-xl px-4 py-2.5 text-sm ${active ? "bg-brand-soft font-medium text-brand" : "text-stone-700 hover:bg-stone-100"}`}
          >
            <Icon className="size-4" /> {label}
          </Link>
        );
      })}
      <form action={signOut}>
        <button type="submit" className="flex w-full shrink-0 items-center gap-3 rounded-xl px-4 py-2.5 text-sm text-stone-700 hover:bg-stone-100">
          <LogOut className="size-4" /> {t("Sign out")}
        </button>
      </form>
    </nav>
  );
}
