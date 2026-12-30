<script setup lang="ts">
import { Award, Hourglass, Link2, Wallet } from "@lucide/vue";
import type { AffiliatePageData } from "#shared/types/pages";
import type { AffiliateCommission, AffiliatePayout } from "#shared/types/store";
import { formatDate } from "#shared/utils/format";
import { queryPage } from "#shared/utils/listing";

const { t, culture, number } = useI18n();
const { get, call } = useApi();
const { timeZone } = useLayoutData().value.store;
const route = useRoute();
const page = computed(() => queryPage(route.query));
usePageSeo({ title: t("Cộng tác viên"), index: false });
const { data, refresh } = await usePageData("affiliate", () => get<AffiliatePageData>("/api/affiliate", { page: page.value }), { watch: [page] });

const account = computed(() => data.value?.account);
// No affiliate program, and the customer is not an affiliate.
const isMissing = computed(() => !account.value || (!account.value.program.enabled && !affiliate.value));
const program = computed(() => account.value!.program);
const affiliate = computed(() => account.value?.affiliate);
const details = computed(() => data.value?.details);
const balance = computed(() => account.value?.balance);
const tier = computed(() => account.value?.tier);
const rates = computed(() => account.value?.rates);

const rate = (value: number) => `${value.toLocaleString(culture, { maximumFractionDigits: 2 })}%`;
const date = (iso: string) => formatDate(iso, culture, timeZone);
const windowText = computed(() => (program.value.attributionDays > 0 ? t("Khách được tính cho bạn trong {0} ngày kể từ khi mở link của bạn.", program.value.attributionDays) : ""));
const baseSource = computed(() => {
  const base = rates.value?.base;
  if (base?.source === "Tier") return t("tỉ lệ của hạng {0}", base.sourceName ?? "");
  return base?.source === "Affiliate" ? t("tỉ lệ riêng của bạn") : t("tỉ lệ chuẩn");
});
const maxClicks = computed(() => Math.max(1, ...(details.value?.dashboard?.series.map((d) => d.clicks) ?? [])));
const tierProgress = computed(() => (tier.value?.next ? Math.min(100, (tier.value.sales.amount * 100) / Math.max(1, tier.value.next.minSales.amount)) : 0));

const targetLabel: Record<string, string> = { Category: t("Danh mục (gồm danh mục con)"), Brand: t("Thương hiệu"), Product: t("Sản phẩm") };
const commissionStatus: Record<AffiliateCommission["status"], string> = { Pending: t("Chờ duyệt"), Approved: t("Đã duyệt"), Paid: t("Đã trả"), Canceled: t("Đã huỷ") };
const payoutStatus: Record<AffiliatePayout["status"], string> = { Requested: t("Đã yêu cầu"), Processing: t("Đang xử lý"), Paid: t("Đã trả"), Rejected: t("Bị từ chối") };

const payout = useTask();
const payoutMessage = ref<FormMessage>(null);
/** Asks for a payout of every approved commission. */
const requestPayout = () =>
  payout.run(async () => {
    const result = await call("/api/shop/me/affiliate/payouts");
    payoutMessage.value = result.ok ? { ok: true, text: t("Đã gửi yêu cầu chi trả. Bạn sẽ nhận email khi tiền được chuyển.") } : { ok: false, text: result.error };
    if (result.ok) await refresh();
  });
</script>

<template>
  <NotFound v-if="!account || isMissing" />

  <section v-else-if="affiliate?.status === 'Pending'">
    <h2 class="mb-6 font-sans text-lg font-semibold">{{ t("Cộng tác viên") }}</h2>
    <div class="card flex flex-col items-center gap-3 px-6 py-16 text-center">
      <Hourglass class="size-10 text-stone-300" />
      <p class="font-medium">{{ t("Đơn đăng ký đang chờ duyệt") }}</p>
      <p class="text-muted">{{ t("Chúng tôi sẽ gửi email cho bạn khi cửa hàng xem xong.") }}</p>
    </div>
  </section>

  <section v-else-if="!affiliate || !details" class="space-y-6">
    <h2 class="font-sans text-lg font-semibold">{{ t("Cộng tác viên") }}</h2>
    <p class="text-muted">
      {{ t("Chia sẻ link cửa hàng và nhận {0} giá trị hàng của mỗi đơn do khách bạn giới thiệu đặt.", rate(program.defaultCommissionRate)) }} {{ windowText }}
    </p>
    <p v-if="affiliate?.status === 'Rejected'" class="alert-error">
      {{ t("Đơn đăng ký trước của bạn chưa được duyệt.") }} {{ affiliate.statusReason ? t("Lý do: {0}", affiliate.statusReason) : "" }}
    </p>
    <AffiliateApplyForm v-if="data?.apply" :countries="data.apply.countries" :profile="data.apply.profile" :terms="program.termsHtml" @done="refresh()" />
    <div v-else class="card p-6 text-muted">
      {{ account.isRegistered ? t("Chương trình cộng tác viên hiện chưa mở.") : t("Hãy đăng nhập bằng tài khoản đã đăng ký để tham gia chương trình cộng tác viên.") }}
    </div>
  </section>

  <section v-else class="space-y-6">
    <div>
      <h2 class="font-sans text-lg font-semibold">{{ t("Cộng tác viên") }}</h2>
      <p class="mt-2 text-muted">
        {{ t("Bạn nhận {0} giá trị hàng trên đơn của khách bạn giới thiệu.", rate(rates?.base.rate ?? affiliate.commissionRate)) }} {{ windowText }}
        {{ rates?.rules.length ? t("Một số sản phẩm có tỉ lệ riêng (xem bên dưới).") : "" }}
      </p>
    </div>
    <p v-if="affiliate.status === 'Suspended'" class="alert-error">
      {{ t("Tài khoản cộng tác viên đang tạm dừng: link của bạn tạm thời không phát sinh hoa hồng mới.") }} {{ affiliate.statusReason ? t("Lý do: {0}", affiliate.statusReason) : "" }}
    </p>

    <div v-if="details.dashboard" class="space-y-4">
      <h3 class="font-sans text-base font-semibold">{{ t("{0} ngày qua", details.dashboard.days) }}</h3>
      <div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard :label="t('Lượt truy cập')" :value="number(details.dashboard.clicks)" />
        <StatCard :label="t('Số đơn hàng')" :value="number(details.dashboard.orders)" :note="t('Chuyển đổi {0}', rate(details.dashboard.conversionRate))" />
        <StatCard :label="t('Doanh số')" :value="details.dashboard.sales.text" />
        <StatCard :label="t('Hoa hồng')" :value="details.dashboard.commission.text" />
      </div>
      <div class="card p-5">
        <p class="mb-3 text-sm text-muted">{{ t("Lượt truy cập theo ngày") }} · {{ t("chấm = ngày có đơn") }}</p>
        <div class="flex h-28 items-end gap-0.5" role="img" :aria-label="t('Lượt truy cập theo ngày')">
          <div v-for="d in details.dashboard.series" :key="d.day" class="flex h-full flex-1 flex-col items-center justify-end gap-1" :title="`${d.day}: ${d.clicks} · ${d.orders}`">
            <span v-if="d.orders > 0" class="size-1.5 rounded-full bg-accent" />
            <div class="w-full rounded-t-sm bg-brand" :style="{ height: `${Math.max(2, (d.clicks * 100) / maxClicks)}%` }" />
          </div>
        </div>
        <template v-if="details.dashboard.sources.length > 0">
          <p class="mb-2 mt-4 text-sm text-muted">{{ t("Nguồn truy cập") }}</p>
          <ul class="grid gap-x-10 gap-y-1 text-sm sm:grid-cols-2">
            <li v-for="s in details.dashboard.sources.slice(0, 6)" :key="s.source" class="flex justify-between gap-3">
              <span>{{ s.source === "direct" ? t("Trực tiếp") : s.source }}</span>
              <span class="font-medium">{{ number(s.clicks) }}</span>
            </li>
          </ul>
        </template>
      </div>
    </div>

    <div v-if="tier && (tier.current || tier.tiers.length > 0)" class="card space-y-4 p-6">
      <div class="flex items-start gap-3">
        <Award class="mt-0.5 size-6 shrink-0 text-accent" />
        <div class="min-w-0 flex-1">
          <p class="text-sm text-muted">{{ t("Hạng của bạn") }}</p>
          <p class="text-lg font-semibold">{{ tier.current ? `${tier.current.name} · ${rate(tier.current.rate)}` : t("Chưa có hạng") }}</p>
          <p v-if="tier.current?.description" class="mt-1 text-sm text-muted">{{ tier.current.description }}</p>
        </div>
        <div class="text-right">
          <p class="text-sm text-muted">{{ tier.periodDays > 0 ? t("Doanh số đã duyệt trong {0} ngày gần nhất", tier.periodDays) : t("Doanh số đã duyệt") }}</p>
          <p class="font-semibold">{{ tier.sales.text }}</p>
        </div>
      </div>
      <div v-if="tier.next && tier.remaining">
        <div class="h-2 overflow-hidden rounded-full bg-stone-100" role="progressbar" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="Math.round(tierProgress)" :aria-label="t('Hạng của bạn')">
          <div class="h-full rounded-full bg-brand" :style="{ width: `${tierProgress}%` }" />
        </div>
        <p class="mt-2 text-sm text-muted">{{ t("Còn {0} doanh số đã duyệt nữa để lên hạng {1} ({2}).", tier.remaining.text, tier.next.name, rate(tier.next.rate)) }}</p>
      </div>
      <p v-else-if="!tier.isLocked && tier.current" class="text-sm text-muted">{{ t("Bạn đang ở hạng cao nhất. Cảm ơn bạn!") }}</p>
      <ul v-if="tier.tiers.length > 1" class="flex flex-wrap gap-2 text-sm">
        <li v-for="x in tier.tiers" :key="x.id" class="rounded-full border px-3 py-1" :class="x.id === tier.current?.id ? 'border-brand font-medium' : 'border-line text-muted'">
          {{ x.name }} · {{ rate(x.rate) }} · {{ x.minSales.amount > 0 ? `≥ ${x.minSales.text}` : t("từ đầu") }}
        </li>
      </ul>
    </div>

    <div v-if="rates && rates.rules.length > 0" class="card space-y-3 p-6">
      <h3 class="font-sans text-base font-semibold">{{ t("Tỉ lệ hoa hồng") }}</h3>
      <p class="text-sm text-muted">{{ t("{0} cho hầu hết sản phẩm ({1}). Những mục sau có tỉ lệ riêng:", rate(rates.base.rate), baseSource) }}</p>
      <div class="overflow-x-auto">
        <table class="w-full text-sm">
          <tbody class="divide-y divide-line">
            <tr v-for="r in rates.rules" :key="`${r.targetType}-${r.targetId}`">
              <td class="py-2 pr-4 text-muted">{{ targetLabel[r.targetType] ?? r.targetType }}</td>
              <td class="py-2 pr-4">
                <NuxtLink v-if="r.slug" class="hover:underline" :to="`/${r.slug}`">{{ r.name }}</NuxtLink>
                <template v-else>{{ r.name }}</template>
              </td>
              <td class="py-2 text-right font-medium">{{ r.rate > 0 ? rate(r.rate) : t("Không tính hoa hồng") }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <AffiliateLinks :parameter="affiliate.linkParameter" :value="affiliate.linkValue" :home-qr="details.homeQr" />
    <AffiliateShortLinks v-if="affiliate.status === 'Active'" :links="details.links" @changed="refresh()" />

    <div class="space-y-4">
      <h3 class="font-sans text-base font-semibold">{{ t("Hoa hồng") }}</h3>
      <div v-if="balance" class="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard :label="t('Chờ duyệt')" :value="balance.pending.text" :note="t('Được duyệt {0} ngày sau khi đơn hoàn tất', program.holdDays)" />
        <StatCard :label="t('Khả dụng')" :value="balance.available.text" />
        <StatCard :label="t('Đang chi trả')" :value="balance.inPayout.text" />
        <StatCard :label="t('Đã trả')" :value="balance.paid.text" />
      </div>
      <div class="card flex flex-wrap items-center justify-between gap-3 p-5">
        <p class="text-sm">
          {{
            account.openPayout
              ? t("Yêu cầu chi trả #{0} ({1}) đang được xử lý.", account.openPayout.id, account.openPayout.amount.text)
              : t("Mức chi trả tối thiểu: {0}.", program.minimumPayout.text)
          }}
        </p>
        <div class="grid justify-items-end gap-2">
          <button type="button" class="btn-primary" :disabled="!account.canRequestPayout || payout.pending.value" @click="requestPayout">
            <Wallet class="size-4" /> {{ balance && balance.available.amount > 0 ? t("Yêu cầu chi trả {0}", balance.available.text) : t("Yêu cầu chi trả") }}
          </button>
          <FormMessage :message="payoutMessage" />
        </div>
      </div>

      <div v-if="details.commissions.total === 0" class="card flex flex-col items-center gap-4 px-6 py-16 text-center">
        <Link2 class="size-10 text-stone-300" />
        <p class="text-muted">{{ t("Chưa có đơn nào. Hãy chia sẻ link: đơn của khách bạn giới thiệu sẽ hiện ở đây.") }}</p>
      </div>
      <div v-else class="card overflow-x-auto">
        <table class="w-full text-sm">
          <thead class="border-b border-line text-left text-muted">
            <tr>
              <th class="px-5 py-3 font-medium">{{ t("Đơn hàng") }}</th>
              <th class="px-5 py-3 font-medium">{{ t("Khách hàng") }}</th>
              <th class="px-5 py-3 text-right font-medium">{{ t("Tiền hàng") }}</th>
              <th class="px-5 py-3 text-right font-medium">{{ t("Hoa hồng") }}</th>
              <th class="px-5 py-3 font-medium">{{ t("Trạng thái") }}</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-line">
            <tr v-for="c in details.commissions.items" :key="c.id" class="align-top">
              <td class="whitespace-nowrap px-5 py-3">
                #{{ c.orderId }}
                <span class="block text-muted">{{ date(c.orderedOn) }}</span>
                <span v-if="c.kind === 'Adjustment'" class="block text-muted">
                  {{ c.amount.amount < 0 ? t("Thu hồi sau chi trả (đơn bị huỷ hoặc trả hàng)") : t("Bù thêm sau chi trả") }}
                </span>
              </td>
              <td class="px-5 py-3">{{ c.customer }}</td>
              <td class="whitespace-nowrap px-5 py-3 text-right">{{ c.baseAmount.text }}</td>
              <td class="whitespace-nowrap px-5 py-3 text-right font-medium" :class="{ 'text-danger': c.amount.amount < 0 }">
                {{ c.amount.text }}
                <span v-if="c.kind === 'Commission'" class="block font-normal text-muted">{{ rate(c.rate) }}</span>
              </td>
              <td class="px-5 py-3">
                {{ commissionStatus[c.status] ?? c.status }}
                <span v-if="c.status === 'Pending' && c.eligibleOn" class="block text-muted">{{ t("Duyệt ngày {0}", date(c.eligibleOn)) }}</span>
                <span v-if="c.note" class="block text-muted">{{ c.note }}</span>
              </td>
            </tr>
          </tbody>
        </table>
        <TablePages :page="details.commissions.page" :page-size="details.commissions.pageSize" :total="details.commissions.total" />
      </div>
    </div>

    <div v-if="details.payouts.length > 0" class="space-y-4">
      <h3 class="font-sans text-base font-semibold">{{ t("Chi trả") }}</h3>
      <div class="card overflow-x-auto">
        <table class="w-full text-sm">
          <thead class="border-b border-line text-left text-muted">
            <tr>
              <th class="px-5 py-3 font-medium">{{ t("Yêu cầu") }}</th>
              <th class="px-5 py-3 text-right font-medium">{{ t("Số tiền") }}</th>
              <th class="px-5 py-3 font-medium">{{ t("Tài khoản ngân hàng") }}</th>
              <th class="px-5 py-3 font-medium">{{ t("Trạng thái") }}</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-line">
            <tr v-for="p in details.payouts" :key="p.id" class="align-top">
              <td class="whitespace-nowrap px-5 py-3">#{{ p.id }}<span class="block text-muted">{{ date(p.createdOn) }}</span></td>
              <td class="whitespace-nowrap px-5 py-3 text-right font-medium">{{ p.amount.text }}</td>
              <td class="px-5 py-3">{{ p.bankName }} · {{ p.accountNumber }}</td>
              <td class="px-5 py-3">
                {{ payoutStatus[p.status] ?? p.status }}
                <span v-if="p.paidOn" class="block text-muted">{{ date(p.paidOn) }} {{ p.transactionReference }}</span>
                <span v-if="p.note" class="block text-muted">{{ p.note }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <AffiliateProfileForm :affiliate="affiliate" @done="refresh()" />
  </section>
</template>
