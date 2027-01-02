import type { Metadata } from "next";
import { getProfile } from "@/lib/auth";
import { getT } from "@/lib/server-i18n";
import { ProfileForm } from "./profile-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Account"), robots: { index: false } };
}

export default async function AccountPage() {
  const [{ t }, profile] = await Promise.all([getT(), getProfile()]);
  if (!profile) return null;

  return (
    <section className="card p-6 sm:p-8">
      <h2 className="font-sans text-lg font-semibold">{t("Profile")}</h2>
      <ProfileForm profile={profile} />
    </section>
  );
}
