export type LinkRel = { rel: "canonical"; href: string } | { rel: "alternate"; hreflang: string; href: string };

/** A path of this site ("/thoi-trang-nu"), which opens in the app; anything else is a plain link. */
export const isSitePath = (href: string) => /^\/(?![/\\])/.test(href) && !/^\/(user-content|api|go)\//.test(href);

/** Only internal paths, so a crafted ?returnUrl= cannot send the shopper to another site. */
export function safeReturnUrl(url: string, fallback = "/") {
  return /^\/(?![/\\])/.test(url) && !/[\t\r\n]/.test(url) ? url : fallback;
}
