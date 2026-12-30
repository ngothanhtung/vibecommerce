<script setup lang="ts">
import { Gift, Handshake, Heart, KeyRound, LogOut, MapPin, Package, Undo2, UserRound } from "@lucide/vue";
import type { Profile } from "#shared/types/store";
import { localePath } from "#shared/utils/locale";

/** Frame of the account pages: who is signed in and the menu. */
const { t, prefix } = useI18n();
const { get, call } = useApi();
const { data: profile } = await usePageData("profile", () => get<Profile>("/api/shop/me"));
const route = useRoute();

const links = [
  { href: "/account", label: t("Thông tin cá nhân"), icon: UserRound },
  { href: "/account/orders", label: t("Đơn hàng của tôi"), icon: Package },
  { href: "/account/returns", label: t("Yêu cầu trả hàng"), icon: Undo2 },
  { href: "/account/reward-points", label: t("Điểm thưởng"), icon: Gift },
  { href: "/account/affiliate", label: t("Cộng tác viên"), icon: Handshake },
  { href: "/account/addresses", label: t("Sổ địa chỉ"), icon: MapPin },
  { href: "/wishlist", label: t("Yêu thích"), icon: Heart },
  { href: "/account/password", label: t("Đổi mật khẩu"), icon: KeyRound },
];
const isActive = (href: string) => (href === "/account" ? route.path === href : route.path.startsWith(href));

// A full page load: nothing of the customer stays in the browser's memory.
async function signOut() {
  await call("/api/auth/logout");
  window.location.assign(localePath(prefix, "/"));
}
</script>

<template>
  <div v-if="profile" class="container-page py-10">
    <p class="text-sm text-muted">{{ t("Xin chào,") }}</p>
    <h1 class="text-4xl font-semibold">{{ profile.fullName || profile.email }}</h1>
    <div class="mt-10 grid gap-10 lg:grid-cols-[14rem_1fr]">
      <nav class="flex gap-1 overflow-x-auto lg:flex-col" :aria-label="t('Tài khoản')">
        <NuxtLink
          v-for="link in links"
          :key="link.href"
          :to="link.href"
          class="flex shrink-0 items-center gap-3 rounded-xl px-4 py-2.5 text-sm"
          :class="isActive(link.href) ? 'bg-brand-soft font-medium text-brand' : 'text-stone-700 hover:bg-stone-100'"
        >
          <component :is="link.icon" class="size-4" /> {{ link.label }}
        </NuxtLink>
        <button type="button" class="flex shrink-0 items-center gap-3 rounded-xl px-4 py-2.5 text-sm text-stone-700 hover:bg-stone-100 lg:w-full" @click="signOut">
          <LogOut class="size-4" /> {{ t("Đăng xuất") }}
        </button>
      </nav>
      <div class="min-w-0"><NuxtPage /></div>
    </div>
  </div>
</template>
