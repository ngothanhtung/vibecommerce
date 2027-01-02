import Link from "@/components/link";
import { getT } from "@/lib/server-i18n";

export default async function NotFound() {
  const { t } = await getT();
  return (
    <div className="container-page flex max-w-xl flex-col items-center py-24 text-center">
      <p className="font-display text-7xl font-semibold text-brand">404</p>
      <h1 className="mt-4 text-3xl font-semibold">{t("Page not found")}</h1>
      <p className="mt-3 text-muted">{t("The page you are looking for does not exist or has been removed.")}</p>
      <Link href="/" className="btn-primary mt-8">
        {t("Back to home")}
      </Link>
    </div>
  );
}
