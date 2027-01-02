# FrontStoreWebNuxtjs

Cửa hàng headless của VibeCommerce viết bằng **Nuxt 4 (Vue 3) + Tailwind CSS 4 + Lucide icons**, chỉ nói chuyện với **FrontStoreApi** (`/store/v1`). Không đọc database, không tham chiếu project .NET nào.

Đây là bản song sinh của [FrontStoreWebNextjs](../FrontStoreWebNextjs): cùng tính năng, giao diện, địa chỉ trang và SEO. Chỉ cần triển khai một trong hai.

## Chạy khi dev

```bash
# 1. Chạy API (repo root)
dotnet run --project src/FrontStoreApi/VibeCommerce.FrontStoreApi   # https://localhost:7300

# 2. Chạy web
cd src/HeadlessWebClients/FrontStoreWebNuxtjs
npm install
npm run dev                                                         # http://localhost:3001
```

Hoặc từ repo root: `./scripts/dev.sh nuxt` (tự bật cả API).

`npm run dev` đọc chứng chỉ dev của API local, lưu vào `.certs/` rồi chạy `nuxt dev` với `NODE_EXTRA_CA_CERTS`, nên không phải tắt kiểm tra TLS. Nếu API chưa chạy lúc khởi động, chạy API rồi khởi động lại `npm run dev`.

## Cấu hình

Chép `.env.example` thành `.env`. Các biến được đọc **khi server khởi động**, không phải lúc build: một bản build dùng được cho nhiều môi trường.

| Biến | Ý nghĩa |
|---|---|
| `STORE_API_URL` | URL công khai của FrontStoreApi (mặc định `https://localhost:7300`). Phải là URL trình duyệt cũng truy cập được. |
| `SITE_URL` | URL công khai của web này, dùng cho link quay về của MoMo / Ngân Lượng, canonical, hreflang, dữ liệu có cấu trúc và sitemap. Cần có khi chạy thật. |
| `SITE_NAME` | Tên cửa hàng ở header, footer, tiêu đề trang. |
| `STOREFRONT_KEY` | Khoá chung với API (`FrontStoreApi:StorefrontKey`): API giới hạn tần suất theo IP của từng khách, và báo web này làm mới trang. Cần khi chạy thật; không đưa ra trình duyệt. |
| `PORT`, `HOST` | Nơi `npm start` lắng nghe (mặc định cổng 3001). |
| `IMAGE_CACHE_DIR` | Thư mục giữ ảnh đã thu nhỏ (mặc định `.cache/images`); user chạy server phải ghi được. |

Phía API nên đặt:

- `FrontStoreApi:StorefrontKey` = `STOREFRONT_KEY` ở trên. Reverse proxy phía trước phải gửi `X-Forwarded-For` (Caddy làm sẵn).
- `FrontStoreApi:StorefrontUrl` = địa chỉ API gọi được tới web này (cùng máy: `http://127.0.0.1:3001`; dev đã đặt sẵn). Nhiều web thì ngăn cách bằng dấu `;`.
- `FrontStoreApi:PasswordResetUrl` = `{SITE_URL}/reset-password` để link trong email quên mật khẩu mở trang của web này.
- `FrontStoreApi:AllowedOrigins` gồm `SITE_URL` nếu có giới hạn origin (link quay về từ cổng thanh toán phải thuộc danh sách này).

## Lệnh

```bash
npm run dev          # dev server
npm run build        # build production vào .output (không cần API)
npm start            # chạy bản build với file .env
npm run lint         # ESLint
npm run typecheck    # vue-tsc
npm run check:i18n   # mọi chuỗi t("…") phải có bản tiếng Anh trong app/locales/en.ts
```

## Kiến trúc

```
app/      trang (pages), component, composable: chạy ở server lẫn trình duyệt
server/   nơi duy nhất gọi FrontStoreApi: API riêng của web, phiên đăng nhập, cache, ảnh, sitemap
shared/   kiểu dữ liệu và hàm dùng chung cho cả hai
```

- **Trình duyệt không gọi FrontStoreApi.** Trang gọi API của chính web này: `/api/store/...` (dữ liệu công khai), `/api/shop/...` (dữ liệu của người mua), `/api/auth/...`. Mỗi nhóm có danh sách đường dẫn được phép; thêm endpoint mới thì thêm vào danh sách đó.
- **Phiên đăng nhập**: access token, refresh token và guest token nằm trong cookie `httpOnly` (`server/utils/session.ts`). `server/middleware/context.ts` tự làm mới access token khi sắp hết hạn. Đăng nhập, đăng ký gửi kèm guest token nên giỏ hàng của khách chuyển vào tài khoản.
- **Đọc dữ liệu** trong trang: `usePageData("key", () => get<T>("/api/..."))`. Không dùng thẳng `useAsyncData`: nó giữ lỗi cho riêng mình, nên API ngừng sẽ trông như trang trống. `find` trả `null` khi không tìm thấy, lúc đó hiển thị `<NotFound />`.
- **Ghi dữ liệu**: `call("/api/...", { method, body })` trả `{ ok, data }` hoặc `{ ok, error }` đã dịch sẵn để hiện trong form.
- **Ngôn ngữ nằm trong địa chỉ**, giống cửa hàng theme: ngôn ngữ mặc định không có tiền tố, ngôn ngữ khác thêm mã (`/vi/ao-thun`). Tiền tố là gốc của router, nên route và link viết không kèm ngôn ngữ: `<NuxtLink to="/cart">`. Riêng trang chủ viết `:to="{ path: '/' }"`.
- **Chuỗi giao diện** viết tiếng Việt làm key: `t("Giỏ hàng")`, bản tiếng Anh trong `app/locales/en.ts`.
- **Màu và logo** theo theme chọn trong trang quản trị (`app/assets/css/main.css`, `public/brand/`).
- **Thanh toán**: hỗ trợ luồng `offline` (COD) và `redirect` (MoMo, Ngân Lượng). Luồng `clientSdk` (Stripe, PayPal, Braintree, Cashfree) chưa có giao diện nên bị ẩn.

## Trang lưu sẵn và làm mới

- Trang chủ, sản phẩm, danh mục, thương hiệu, tin tức, trang CMS được dựng ở lượt xem đầu tiên rồi giữ trong bộ nhớ, riêng cho từng cặp ngôn ngữ và tiền tệ (`server/plugins/pages.ts`). Trang có dữ liệu của khách không bao giờ được giữ. Số trên giỏ hàng do trình duyệt hỏi riêng.
- **Làm mới theo sự kiện**: khi lưu trong trang quản trị, FrontStoreApi gửi các nhãn liên quan (`products`, `product:12`, …) tới `POST /api/revalidate`; `server/utils/cache-tags.ts` cho biết câu trả lời nào mang nhãn nào. Thường mất khoảng 1 giây.
- Ngoài ra dữ liệu tự làm mới sau 5 phút (1 phút khi không có `STOREFRONT_KEY`).
- API ngừng thì các trang đã lưu vẫn hiện; giỏ hàng, thanh toán và trang chưa lưu báo lỗi 503.
- Cache nằm trong bộ nhớ, nên chạy **một tiến trình**. Khi dev không giữ HTML.

## Ảnh và SEO

- `<StoreImage>` lấy ảnh qua `/_img/{chiều rộng}/{tên file}`: server thu nhỏ, đổi sang AVIF/WebP và giữ trên đĩa 31 ngày. Ảnh chính của trang dùng `priority`, mỗi trang chỉ một ảnh.
- Canonical, hreflang (`usePageSeo`), dữ liệu có cấu trúc JSON-LD (`app/utils/structured-data.ts`), `/sitemap.xml`, `/robots.txt`. Tất cả cần `SITE_URL`.
- Đo Lighthouse trên bản production (`npm run build && npm start`), mở trang một lần trước khi đo.

## Triển khai

Xem [Cửa hàng Nuxt trên server](https://ngothanhtung.github.io/vibecommerce/docs/guide/?lang=vi#server-nuxt). Build trên cùng loại hệ điều hành với server, vì `.output` chứa thư viện xử lý ảnh (`sharp`) của máy build.
