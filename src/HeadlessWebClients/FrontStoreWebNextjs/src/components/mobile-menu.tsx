"use client";

import { Heart, Menu, User, X } from "lucide-react";
import { useEffect, useState } from "react";
import Link, { usePath } from "@/components/link";
import type { CategoryNode } from "@/lib/catalog";
import { useT } from "./i18n-provider";

export function MobileMenu({ categories }: { categories: CategoryNode[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);

  return (
    <div className="xl:hidden">
      <button type="button" className="btn-ghost -ml-3" onClick={() => setOpen(true)} aria-label={t("Open menu")}>
        <Menu className="size-5" />
      </button>
      {open && <Drawer categories={categories} close={() => setOpen(false)} />}
    </div>
  );
}

function Drawer({ categories, close }: { categories: CategoryNode[]; close: () => void }) {
  const t = useT();
  const path = usePath();
  const [openedOn] = useState(path);
  // Going to another page closes it.
  useEffect(() => {
    if (path !== openedOn) close();
  }, [path, openedOn, close]);

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-black/30" onClick={close} />
      <div className="absolute inset-y-0 left-0 flex w-80 max-w-[85%] flex-col bg-white shadow-xl">
        <div className="flex h-16 items-center justify-between border-b border-line px-4">
          <span className="font-medium">{t("Categories")}</span>
          <button type="button" className="btn-ghost" onClick={close} aria-label={t("Close")}>
            <X className="size-5" />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto p-2">
          {categories.map((c) => (
            <div key={c.id}>
              <Link href={`/${c.slug}`} className="block rounded-lg px-3 py-2.5 font-medium hover:bg-stone-100">
                {c.name}
              </Link>
              {c.children.map((child) => (
                <Link key={child.id} href={`/${child.slug}`} className="block rounded-lg py-2 pl-7 pr-3 text-sm text-stone-600 hover:bg-stone-100">
                  {child.name}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="grid grid-cols-2 gap-2 border-t border-line p-3">
          <Link href="/account" className="btn-outline">
            <User className="size-4" /> {t("Account")}
          </Link>
          <Link href="/wishlist" className="btn-outline">
            <Heart className="size-4" /> {t("Wishlist")}
          </Link>
        </div>
      </div>
    </div>
  );
}
