import { CircleAlertIcon, RefreshCwIcon, ServerOffIcon } from "lucide-react"
import type { ReactNode } from "react"
import { Link, useRouteError } from "react-router"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { t } from "@/lib/i18n"

function FullPage({ children }: { children: ReactNode }) {
  return <main className="grid min-h-svh place-items-center p-6">{children}</main>
}

/** Shown instead of the app while the API does not answer; the session query keeps asking and the app opens by itself. */
export function ServerUnreachable() {
  return (
    <FullPage>
      <Empty role="status">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <ServerOffIcon />
          </EmptyMedia>
          <EmptyTitle>{t("Can't reach the server")}</EmptyTitle>
          <EmptyDescription>{t("The admin server is starting or has stopped. This page opens by itself once it is back.")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" onClick={() => window.location.reload()}>
            <RefreshCwIcon aria-hidden /> {t("Try again now")}
          </Button>
          {import.meta.env.DEV ? (
            <p className="text-muted-foreground">
              {t("Development machine: start BackOfficeApi with")} <code className="font-mono text-foreground">./scripts/dev.sh</code>
            </p>
          ) : null}
        </EmptyContent>
      </Empty>
    </FullPage>
  )
}

/** Error of a page inside the app: the menu and the header stay usable. */
export function PageError() {
  const error = useRouteError()
  const detail = error instanceof Error ? error.message : undefined
  return (
    <Empty role="alert">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <CircleAlertIcon />
        </EmptyMedia>
        <EmptyTitle>{t("Something went wrong on this page")}</EmptyTitle>
        <EmptyDescription>{t("Reload the page. If it still fails, send the text below to your system administrator.")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        {detail ? <code className="max-w-full rounded-md bg-muted px-3 py-2 font-mono text-xs break-words">{detail}</code> : null}
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={() => window.location.reload()}>
            <RefreshCwIcon aria-hidden /> {t("Reload")}
          </Button>
          <Button variant="outline" render={<Link to="/" />} nativeButton={false}>
            {t("Go to the home page")}
          </Button>
        </div>
      </EmptyContent>
    </Empty>
  )
}

/** Error of the app itself (or of a page without the app shell), instead of React Router's developer screen. */
export function AppError() {
  return (
    <FullPage>
      <PageError />
    </FullPage>
  )
}
