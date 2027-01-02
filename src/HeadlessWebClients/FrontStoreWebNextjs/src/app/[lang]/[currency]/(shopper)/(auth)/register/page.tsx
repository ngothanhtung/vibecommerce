import type { Metadata } from "next";
import { redirectTo } from "@/lib/api";
import { getProfile, isSignedIn, safeReturnUrl } from "@/lib/auth";
import { getT } from "@/lib/server-i18n";
import { RefusedSession } from "../refused-session";
import { RegisterForm } from "./register-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Register"), robots: { index: false } };
}

export default async function RegisterPage({ searchParams }: PageProps<"/[lang]/[currency]/register">) {
  const params = await searchParams;
  const returnUrl = safeReturnUrl(typeof params.returnUrl === "string" ? params.returnUrl : null);
  // Not just "has a token": a refused one would send the shopper back and forth between here and `returnUrl`.
  if (await getProfile()) return redirectTo(returnUrl);
  return (
    <>
      {(await isSignedIn()) && <RefusedSession />}
      <RegisterForm returnUrl={returnUrl} />
    </>
  );
}
