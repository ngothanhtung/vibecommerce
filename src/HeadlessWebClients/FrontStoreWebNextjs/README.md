# FrontStoreWebNextjs

Cửa hàng headless của VibeCommerce viết bằng **Next.js 16 (App Router) + Tailwind CSS 4 + Lucide icons**, chỉ nói chuyện với **FrontStoreApi** (`/store/v1`). Không đọc database, không tham chiếu project .NET nào.

## Chạy khi dev

```bash
# 1. Chạy API (repo root)
dotnet run --project src/FrontStoreApi/VibeCommerce.FrontStoreApi   # https://localhost:7300

# 2. Chạy web
cd src/HeadlessWebClients/FrontStoreWebNextjs
npm install
npm run dev                                                         # http://localhost:3000
```

`npm run dev` (`scripts/dev.mjs`) đọc chứng chỉ dev của API local (qua TLS handshake), lưu vào `.certs/aspnet-dev.pem` rồi chạy `next dev` với `NODE_EXTRA_CA_CERTS`, nên server Next gọi `https://localhost:7300` mà không phải tắt kiểm tra TLS. Nếu API chưa chạy lúc khởi động, chạy API rồi khởi động lại `npm run dev`.

Cấu hình: chép `.env.example` thành `.env.local`.

| Biến | Ý nghĩa |
|---|---|
| `STORE_API_URL` | URL công khai của FrontStoreApi (mặc định `https://localhost:7300`). Ảnh trả về theo host đã gọi API, nên đây phải là URL trình duyệt truy cập được. |
| `SITE_URL` | URL công khai của web này, dùng cho return URL của MoMo / Ngân Lượng, link canonical, hreflang và sitemap. Cần có khi chạy thật, **cả lúc build**: thiếu thì trang không có canonical/hreflang và sitemap rỗng. |
| `NEXT_PUBLIC_SITE_NAME` | Tên cửa hàng ở header, footer, tiêu đề trang. |
| `STOREFRONT_KEY` | Khoá chung với API (`FrontStoreApi:StorefrontKey`), để API giới hạn tần suất theo IP của từng khách thay vì tính chung cho cả server này, và để API báo web này làm mới trang (`/api/revalidate`). Cần khi chạy thật, cả lúc build; không đưa ra trình duyệt. |

Phía API nên đặt:
- `FrontStoreApi:StorefrontKey` = `STOREFRONT_KEY` ở trên. Reverse proxy phía trước web này phải gửi `X-Forwarded-For` (Caddy làm sẵn).
- `FrontStoreApi:StorefrontUrl` = địa chỉ API gọi được tới web này (cùng máy: `http://127.0.0.1:3000`; dev đã đặt sẵn), để thay đổi trong back office hiện ngay. Xem "Trang tĩnh và làm mới".
- `FrontStoreApi:PasswordResetUrl` = `{SITE_URL}/reset-password` để link trong email quên mật khẩu mở trang của web này (khi dev đã đặt sẵn trong `appsettings.Development.json` của API).
- `FrontStoreApi:AllowedOrigins` gồm `SITE_URL` nếu muốn giới hạn origin (return URL thanh toán phải thuộc danh sách này khi có cấu hình).

## Lệnh

```bash
npm run dev          # dev server
npm run build        # build production (cần API chạy được)
npm start            # chạy bản build
npm run lint         # ESLint
npm run typecheck    # next typegen + tsc --noEmit
npm run check:i18n   # mọi chuỗi t("…") phải có bản tiếng Anh trong src/locales/en.ts
```

## Kiến trúc

- **Server Components đọc dữ liệu**, **Server Actions ghi dữ liệu** (`src/app/actions/*`). Trình duyệt không gọi FrontStoreApi trực tiếp (trừ danh sách tỉnh/phường qua route `/api/locations/...`).
- **Phiên đăng nhập**: access token, refresh token và `X-Guest-Token` nằm trong cookie `httpOnly` (`src/lib/session-cookies.ts`), chỉ server Next đọc. `src/proxy.ts` tự gọi `auth/refresh` khi access token sắp hết hạn. Đăng nhập/đăng ký gửi kèm guest token nên giỏ hàng của khách chuyển vào tài khoản.
- **Gọi API**: `publicGet` / `publicFind` (`src/lib/public-data.ts`) cho dữ liệu công khai (cache theo URL, ngôn ngữ ở `?culture=`), `storeApi` (`src/lib/api.ts`) cho dữ liệu của người mua (gửi token, không cache), `action()` đổi lỗi ProblemDetails thành thông báo cho form.
- **URL giống cửa hàng theme**: `/{slug}` được phân giải qua `GET slugs/{slug}` thành trang sản phẩm, danh mục, thương hiệu, trang CMS, tin tức (`src/app/[lang]/[currency]/[slug]`), nên link trong menu CMS dùng được nguyên.
- **Ngôn ngữ nằm trong địa chỉ**, giống cửa hàng theme: ngôn ngữ mặc định không có tiền tố (`/ao-thun`), ngôn ngữ khác thêm mã (`/en/ao-thun`). Link viết không tiền tố bằng `Link` / `useRouter` của `@/components/link` (không dùng `next/link`), chuyển hướng trong Server Action bằng `return redirectTo("/…")`. Chuỗi giao diện viết tiếng Việt làm key `t("Giỏ hàng")`, bản tiếng Anh trong `src/locales/en.ts`.
- **Thanh toán**: hỗ trợ luồng `offline` (COD) và `redirect` (MoMo, Ngân Lượng: quay về `/checkout/return/{method}` rồi gọi `payments/{method}/confirm`). Luồng `clientSdk` (Stripe, PayPal, Braintree, Cashfree) chưa có UI nên bị ẩn ở bước thanh toán.

## Trang tĩnh và làm mới

Trang chủ, sản phẩm, danh mục, thương hiệu, tin tức, trang CMS là **trang tĩnh** (Next.js Cache Components): dựng lúc build hoặc ở lượt xem đầu tiên, sau đó phục vụ từ cache. Phần của riêng từng khách (số trên giỏ hàng, kết quả lọc, giỏ, thanh toán, tài khoản) được gửi tiếp sau phần tĩnh.

- `src/proxy.ts` ánh xạ địa chỉ khách thấy (`/en/ao-thun`) sang trang `app/[lang]/[currency]/[slug]` (`/en-US/USD/ao-thun`). Mỗi cặp ngôn ngữ và tiền tệ là một trang tĩnh riêng, nên trang công khai **không được đọc `cookies()` / `headers()`** ngoài `<Suspense>`: lấy ngôn ngữ, tiền tệ bằng `getCulture()`, `getPrefix()`, `getCurrency()` của `public-data.ts`.
- Trang của từng khách nằm trong `[currency]/(shopper)/`, có sẵn `noindex`; trang đọc dữ liệu của khách cần `loading.tsx` ngay cạnh nó.
- **Làm mới theo sự kiện**: khi lưu trong back office, FrontStoreApi gửi các nhãn liên quan (`products`, `product:12`, `pages`, …) tới `POST /api/revalidate`; `src/lib/cache-tags.ts` cho biết câu trả lời nào của API mang nhãn nào. Thường mất khoảng 1 giây. Ngôn ngữ và tiền tệ mới bật có hiệu lực sau khoảng 10 giây.
- Ngoài ra mỗi trang tự làm mới sau 5 phút (cho những thứ đổi theo giờ, như giá khuyến mãi bắt đầu có hiệu lực); 1 phút khi không có `STOREFRONT_KEY`.
- Khi khởi động, server đánh dấu mọi trang là cũ (`src/instrumentation.ts`), vì thay đổi trong lúc nó tắt không ai báo cho nó.
- Cache nằm trong bộ nhớ của tiến trình, nên chạy **một tiến trình** `next start`. Chạy nhiều bản thì cần `cacheHandlers` dùng chung và gửi làm mới tới từng bản.
- API ngừng thì các trang đã lưu vẫn hiện; giỏ hàng và thanh toán thì không.

## SEO và tốc độ

- **Dữ liệu có cấu trúc (JSON-LD)** trong `src/lib/structured-data.ts`: cửa hàng (trang chủ), sản phẩm (giá theo tiền tệ của trang, còn hàng, số sao, SKU, mã vạch), bài viết, breadcrumb. Cần `SITE_URL`. Kiểm tra trang đã lên mạng bằng [Rich Results Test](https://search.google.com/test/rich-results).
- Ảnh chính của trang dùng `preload fetchPriority="high"`, mỗi trang chỉ một ảnh; ảnh còn lại để tải trễ. Ảnh được đổi sang AVIF/WebP và lưu 31 ngày.
- Đo bằng Lighthouse trên **bản production** (`npm run build && npm start`), không đo trên `npm run dev`. Mở trang một lần trước khi đo để ảnh đã được đổi định dạng.

## Trang

| Đường dẫn | Nội dung |
|---|---|
| `/` | Trang chủ: hero rồi widget của 3 vị trí trang chủ (`GET widgets`, quản trị tại **Nội dung > Widget**). Có widget "Banner đầu trang (hero)" đang hiển thị thì nó thay hero có sẵn. Cửa hàng chưa có widget nào khác thì hiện danh mục nổi bật, sản phẩm mới, đang giảm giá |
| `/{slug}` | Sản phẩm (chọn biến thể, thêm giỏ, yêu thích), danh mục / thương hiệu (lọc, sắp xếp, phân trang), trang CMS, tin tức |
| `/search?q=` | Tìm kiếm |
| `/sitemap.xml`, `/robots.txt` | Mọi trang công khai ở mọi ngôn ngữ (`GET store/v1/sitemap`) |
| `/news` | Tin tức |
| `/cart` | Giỏ hàng, kiểm tra mã giảm giá |
| `/checkout/{id}` | Địa chỉ (sổ địa chỉ hoặc nhập mới), phí vận chuyển, phương thức thanh toán, đặt hàng |
| `/login`, `/register`, `/forgot-password`, `/reset-password` | Tài khoản |
| `/account`, `/account/orders`, `/account/addresses`, `/account/password`, `/wishlist` | Khu vực khách hàng |

## Triển khai

`npm ci && npm run build && npm start` (Node 20.9+), đặt sau Caddy như các host khác, ví dụ `shop.example.vn` → `127.0.0.1:3000`. `STORE_API_URL` trỏ tới tên miền công khai của FrontStoreApi.

## Widget

Trang hiển thị mọi vị trí widget chuẩn (`ZONE` trong `src/lib/widgets.ts`): `home-featured`, `home-main`,
`home-after-main` (trang chủ), `category-top`, `category-bottom` (trang danh mục), `product-after-details`
(trang sản phẩm), `cart-top`, `cart-bottom` (giỏ hàng), `checkout-top`, `checkout-sidebar` (dưới tóm tắt
đơn hàng), `checkout-success` (thanh toán), `footer-top` (mọi trang). Đặt một vị trí ở trang khác bằng
`<WidgetSlot zone={ZONE.x} />` (thêm `inset` khi nằm trong `container-page`). Danh sách vị trí và theme nào
hiển thị chúng xem ở **Nội dung > Vị trí widget** trong back office. Một widget có thể đặt ở nhiều vị trí: `GET widgets` trả nó
một lần cho mỗi vị trí (cùng `id`, khác `zone`), nên key của React gồm cả zone và id.
