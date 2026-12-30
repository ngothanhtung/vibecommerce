import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { redirectTo, storeApi, storeFind } from "@/lib/api";
import { requireSignIn } from "@/lib/auth";
import { WidgetSlot } from "@/components/widgets/widget-zone";
import { publicGet } from "@/lib/public-data";
import { getT } from "@/lib/server-i18n";
import type { Checkout, Country, PaymentMethod, SavedAddress } from "@/lib/types";
import { ZONE } from "@/lib/widgets";
import { CheckoutForm } from "./checkout-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Thanh toán"), robots: { index: false } };
}

export default async function CheckoutPage({ params }: PageProps<"/[lang]/[currency]/checkout/[id]">) {
  const { id } = await params;
  await requireSignIn(`/checkout/${id}`);

  const checkout = await storeFind<Checkout>(`/checkouts/${encodeURIComponent(id)}`);
  if (!checkout) notFound();
  if (checkout.isOrdered) return redirectTo("/account/orders");

  const [{ t }, addresses, countries, methods] = await Promise.all([
    getT(),
    storeApi<SavedAddress[]>("/me/addresses"),
    publicGet<Country[]>("/countries"),
    storeApi<PaymentMethod[]>("/payment-methods"),
  ]);

  return (
    <div className="container-page py-10">
      <h1 className="text-4xl font-semibold">{t("Thanh toán")}</h1>
      <WidgetSlot zone={ZONE.checkoutTop} inset />
      <CheckoutForm
        checkout={checkout}
        addresses={addresses}
        countries={countries}
        paymentMethods={methods}
        sidebar={<WidgetSlot zone={ZONE.checkoutSidebar} inset />}
      />
    </div>
  );
}
