import type { Metadata } from "next";
import { CircleCheck } from "lucide-react";
import Link from "@/components/link";
import { requireSignIn } from "@/lib/auth";
import { WidgetSlot } from "@/components/widgets/widget-zone";
import { getT } from "@/lib/server-i18n";
import { ZONE } from "@/lib/widgets";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Order placed"), robots: { index: false } };
}

export default async function OrderCompletePage({ params }: PageProps<"/[lang]/[currency]/checkout/complete/[orderId]">) {
  const { orderId } = await params;
  await requireSignIn(`/account/orders/${orderId}`);
  const { t } = await getT();

  return (
    <>
      <div className="container-page flex max-w-xl flex-col items-center py-20 text-center">
        <CircleCheck className="size-16 text-brand" strokeWidth={1.5} />
        <h1 className="mt-6 text-4xl font-semibold">{t("Thank you for your order!")}</h1>
        <p className="mt-4 text-muted">{t("Order #{0} has been received. We will contact you soon about delivery.", orderId)}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href={`/account/orders/${orderId}`} className="btn-primary">
            {t("View order")}
          </Link>
          <Link href="/" className="btn-outline">
            {t("Continue shopping")}
          </Link>
        </div>
      </div>
      <div className="container-page pb-16">
        <WidgetSlot zone={ZONE.checkoutSuccess} inset />
      </div>
    </>
  );
}
