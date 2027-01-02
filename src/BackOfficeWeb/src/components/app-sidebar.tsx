import { ArrowLeftIcon, ChevronRightIcon } from "lucide-react"
import { cn } from "cn"
import * as React from "react"
import { useLocation } from "react-router"

import { NavMain } from "@/components/nav-main"
import { NavProjects } from "@/components/nav-projects"
import { NavUser } from "@/components/nav-user"
import { TeamSwitcher } from "@/components/team-switcher"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar"
import { DASHBOARD, NAV, QUICK_ACTIONS, SETTINGS, SYSTEM, isSettingsRoute, visibleItems } from "@/lib/nav"
import { useCan, useSession } from "@/lib/session"
import { t } from "@/lib/i18n"

/** The shadcn/ui sidebar-07 block (collapses to icons), filled with the back-office navigation. */
export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const session = useSession()
  const { pathname } = useLocation()
  const { isMobile, setOpenMobile } = useSidebar()

  // On phones the sidebar is a sheet: close it once a destination is chosen.
  React.useEffect(() => {
    if (isMobile) setOpenMobile(false)
  }, [pathname, isMobile, setOpenMobile])

  const can = useCan()
  // Two menus: the daily one and the settings. The page decides; the "System" and back buttons only turn the menu over,
  // until another page is opened.
  const [turned, setTurned] = React.useState<{ at: string; settings: boolean } | null>(null)
  const settings = turned?.at === pathname ? turned.settings : isSettingsRoute(pathname)
  const visible = (all: typeof NAV) => all.map((group) => ({ ...group, items: visibleItems(group.items, can, session.isAdmin) })).filter((group) => group.items.length)
  const groups = visible(settings ? SETTINGS : NAV)
  const role = session.isAdmin ? t("Administrator") : t("Staff")

  return (
    // Navigation text in weight 500, as in the Medusa admin.
    <Sidebar collapsible="icon" {...props} className={cn("font-medium", props.className)}>
      {/* border-b lines up with the page header (64px, 48px collapsed to icons); 1px less bottom padding pays for the border. */}
      <SidebarHeader className="border-b pb-[calc(--spacing(2)-1px)]">
        <TeamSwitcher store={{ name: "VibeCommerce", plan: role, storefrontUrl: session.storefrontUrl, canManageStore: can("settings.store.manage") }} />
      </SidebarHeader>
      <SidebarContent>
        {settings ? (
          <>
            <SidebarGroup className="pb-0">
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton tooltip={t("Back to main menu")} onClick={() => setTurned({ at: pathname, settings: false })}>
                    <ArrowLeftIcon aria-hidden />
                    <span>{t("Back to main menu")}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroup>
            <NavMain key="settings" groups={groups} />
          </>
        ) : (
          <NavMain key="main" home={DASHBOARD} groups={groups}>
            <NavProjects items={visibleItems(QUICK_ACTIONS, can, session.isAdmin)} />
          </NavMain>
        )}
      </SidebarContent>
      <SidebarFooter>
        {!settings && visible(SETTINGS).length ? (
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton tooltip={SYSTEM.label} onClick={() => setTurned({ at: pathname, settings: true })}>
                <SYSTEM.icon aria-hidden />
                <span>{SYSTEM.label}</span>
                <ChevronRightIcon className="ml-auto" aria-hidden />
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        ) : null}
        <NavUser user={{ name: session.fullName, email: session.email, role, storefrontUrl: session.storefrontUrl }} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
