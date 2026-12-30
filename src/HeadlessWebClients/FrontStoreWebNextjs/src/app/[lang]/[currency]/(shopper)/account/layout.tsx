import { Suspense } from "react";
import { PagePlaceholder } from "@/components/page-placeholder";
import { redirectTo } from "@/lib/api";
import { getProfile, requireSignIn } from "@/lib/auth";
import { getT } from "@/lib/server-i18n";
import { AccountNav } from "./account-nav";

export default function AccountLayout({ children }: LayoutProps<"/[lang]/[currency]/account">) {
  return (
    <Suspense fallback={<PagePlaceholder />}>
      <Account>{children}</Account>
    </Suspense>
  );
}

async function Account({ children }: { children: React.ReactNode }) {
  await requireSignIn("/account");
  const [{ t }, profile] = await Promise.all([getT(), getProfile()]);
  // The token was refused: sign in again.
  if (!profile) return redirectTo("/login?returnUrl=/account");

  return (
    <div className="container-page py-10">
      <p className="text-sm text-muted">{t("Xin chào,")}</p>
      <h1 className="text-4xl font-semibold">{profile.fullName || profile.email}</h1>
      <div className="mt-10 grid gap-10 lg:grid-cols-[14rem_1fr]">
        <AccountNav />
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
