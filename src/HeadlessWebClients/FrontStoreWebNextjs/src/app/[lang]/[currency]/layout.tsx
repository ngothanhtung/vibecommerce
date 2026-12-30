import type { Metadata } from "next";
import { Be_Vietnam_Pro, Fraunces } from "next/font/google";
import { notFound } from "next/navigation";
import { I18nProvider } from "@/components/i18n-provider";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { WidgetSlot } from "@/components/widgets/widget-zone";
import { getT } from "@/lib/server-i18n";
import { getStoreInfo } from "@/lib/shared-data";
import { SITE_NAME } from "@/lib/site-name";
import { logoOf, themeOf } from "@/lib/theme";
import { ZONE } from "@/lib/widgets";
import "../../globals.css";

const sans = Be_Vietnam_Pro({
  variable: "--font-be-vietnam",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
});

const display = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin", "vietnamese"],
});

/** Every language with the currency it starts with; other currencies are built when a shopper picks them. */
export async function generateStaticParams() {
  const store = await getStoreInfo();
  return store.cultures.map((c) => ({ lang: c.id, currency: store.currencies.find((x) => x.code === c.currency)?.code ?? store.currency.code }));
}

export async function generateMetadata(): Promise<Metadata> {
  const [{ t }, store] = await Promise.all([getT(), getStoreInfo()]);
  return {
    title: { default: SITE_NAME, template: `%s | ${SITE_NAME}` },
    description: t("Cửa hàng trực tuyến"),
    icons: { icon: { url: logoOf(store), type: "image/svg+xml" } },
  };
}

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]/[currency]">) {
  const [{ lang, culture, prefix }, store, { lang: requested }] = await Promise.all([getT(), getStoreInfo(), params]);
  // Only addresses the proxy does not map ("/a/b.png") get here with something else.
  if (requested !== culture) notFound();

  return (
    <html lang={culture} data-theme={themeOf(store)} className={`${sans.variable} ${display.variable}`}>
      <body className="flex min-h-screen flex-col">
        <I18nProvider lang={lang} culture={culture} prefix={prefix} timeZone={store.timeZone}>
          <SiteHeader />
          <main className="flex-1">{children}</main>
          <WidgetSlot zone={ZONE.footerTop} />
          <SiteFooter />
        </I18nProvider>
      </body>
    </html>
  );
}
