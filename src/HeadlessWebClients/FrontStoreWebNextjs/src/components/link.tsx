"use client";

import NextLink from "next/link";
import { usePathname, useRouter as useNextRouter } from "next/navigation";
import { useMemo, type ComponentProps } from "react";
import { localePath } from "@/lib/locale";
import { useI18n } from "./i18n-provider";

/** next/link for paths of this site written without a language ("/cart"): it keeps the shopper in theirs. */
export default function Link({ href, ...props }: Omit<ComponentProps<typeof NextLink>, "href"> & { href: string }) {
  const { prefix } = useI18n();
  return <NextLink href={localePath(prefix, href)} {...props} />;
}

/** The router with the same rule for `push`. */
export function useRouter() {
  const router = useNextRouter();
  const { prefix } = useI18n();
  return useMemo(
    () => ({
      push: (href: string, options?: Parameters<typeof router.push>[1]) => router.push(localePath(prefix, href), options),
      refresh: () => router.refresh(),
    }),
    [router, prefix],
  );
}

/** The page's path in the address bar without its language, for event handlers: unlike `usePath` it is not rendered. */
export function currentPath(prefix: string) {
  return withoutPrefix(window.location.pathname, prefix);
}

const withoutPrefix = (pathname: string, prefix: string) => (prefix && `/${pathname.split("/")[1]}` === prefix ? pathname.slice(prefix.length) || "/" : pathname);

/**
 * Path of the page without its language: "/account/orders". While rendering on the server the path is the one the
 * proxy mapped to ("/en-US/USD/account/orders"), in the browser the address ("/en/account/orders").
 */
export function usePath() {
  const pathname = usePathname();
  const { culture, prefix } = useI18n();
  const [, first, second, ...rest] = pathname.split("/");
  if (first === culture && /^[A-Z]{3}$/.test(second ?? "")) return `/${rest.join("/")}`;
  return withoutPrefix(pathname, prefix);
}
