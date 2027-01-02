import { Link } from "react-router"
import { Button } from "@/components/ui/button"
import { t } from "@/lib/i18n"

export function NotFoundPage() {
  return (
    <div className="grid place-items-center gap-3 py-24 text-center">
      <p className="text-5xl font-medium text-muted-foreground">404</p>
      <p className="font-medium">{t("This page does not exist in the admin.")}</p>
      <Button render={<Link to="/" />}>{t("Back to the dashboard")}</Button>
    </div>
  )
}
