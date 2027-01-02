<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-dark.svg">
    <img src="docs/brand/logo.svg" alt="VibeCommerce" height="48">
  </picture>
</h1>

**English** · [Tiếng Việt](#tiếng-việt)

An online store you run yourself: a shop for your customers, an admin site for you and a cash register app for the counter.
It comes with six themes, **Green Store** (fresh produce), **Fashion Store** (clothing), **Beauty Store** (cosmetics), **Home Store** (furniture), **Electro Store** (appliances and electronics) and **Vibe**, in Vietnamese, English, Japanese and Korean. Prices are in USD by default; the setup wizard offers ten currencies, and shoppers can view prices in any of them at the rates you set.

## What's inside

| Part | What it is | Address on your computer |
|---|---|---|
| **Shop** | What customers see: products, cart, checkout | https://localhost:7100 |
| **Admin** | Where you manage products, stock, orders, customers and content | http://localhost:5173 |
| **Next.js shop** | A second shop, built on the store API | http://localhost:3000 |
| **Nuxt shop** | The same second shop, written with Nuxt (Vue): pick the one your team knows | http://localhost:3001 |
| **Store API** | JSON API for your own shop or mobile app | https://localhost:7300/docs |
| **Cash register (POS)** | Desktop app for selling at the counter or in a restaurant, with its own API | https://localhost:7400/docs |
| **Database** | PostgreSQL, stores everything | runs in Docker |

## Try it on your computer

You need [Docker](https://www.docker.com/products/docker-desktop/), the [.NET 11 SDK](https://dotnet.microsoft.com/download/dotnet/11.0) and [Node.js 22+](https://nodejs.org).
Open a terminal in this folder (on Windows, use Git Bash or WSL) and run:

```bash
# Database
docker run -d --name vibe-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=vibecommerce -p 5432:5432 postgres:17

# Connection string
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "Host=localhost;Port=5432;Database=vibecommerce;Username=postgres;Password=postgres" --project src/Core/VibeCommerce.Migrations

# HTTPS certificate for localhost
dotnet dev-certs https --trust

# Create the database tables and start everything (Ctrl+C stops it)
./scripts/dev.sh --migrate
```

1. Open the admin at http://localhost:5173 and sign in with **admin@vibecommerce.com** / **1qazZAQ!**
2. A setup wizard opens on a new database: language, sample data, theme, time zone, then optional steps you can skip. Everything starts in English; pick Vietnamese, Japanese or Korean in the first step.
3. Open the shop at https://localhost:7100.

Next time, `./scripts/dev.sh` is enough. The default password only works on a development machine.

## Guides

Every guide is in English and Vietnamese; the API reference is in English. Without internet, open `docs/guide/index.html` from this folder.

| Guide | What it covers |
|---|---|
| [Install and run](https://ngothanhtung.github.io/vibecommerce/docs/guide/?lang=en#install) | Running the project on your computer, common errors |
| [Go live on a server](https://ngothanhtung.github.io/vibecommerce/docs/guide/?lang=en#server) | Going live on a Linux server (VPS); server files are in [`deploy/`](deploy) |
| [System overview](https://ngothanhtung.github.io/vibecommerce/?lang=en) | Architecture, business flows, tech stack and how to extend it (English and Vietnamese) |
| [API reference](https://ngothanhtung.github.io/vibecommerce/docs/api/?lang=en) | OpenAPI reference of the Store, BackOffice and POS APIs |
| [Detailed guide](https://ngothanhtung.github.io/vibecommerce/docs/guide/?lang=en) | Using the store, cash register, seller and shipper portals, delivery carriers, themes |

## Working with an AI assistant

[CLAUDE.md](CLAUDE.md) explains the project to AI coding assistants such as Claude Code: the structure, the rules and the commands.
Ask the assistant to read it first.

## License

**Free for commercial use.** VibeCommerce is released under the [Apache License 2.0](LICENSE): you may run your business on it, change it, and sell it or services built on it, without paying or asking.

- When you pass the source or a modified version on to others, include [LICENSE](LICENSE), keep the copyright notices and state which files you changed.
- The software comes as is, without warranty.
- The sample photos have their own licenses, listed in `CREDITS.md` for each set: [GreenStore](src/Core/Modules/VibeCommerce.Module.SampleData/SampleContent/GreenStore/CREDITS.md), [FashionStore](src/Core/Modules/VibeCommerce.Module.SampleData/SampleContent/FashionStore/CREDITS.md), [BeautyStore](src/Core/Modules/VibeCommerce.Module.SampleData/SampleContent/BeautyStore/CREDITS.md), [HomeStore](src/Core/Modules/VibeCommerce.Module.SampleData/SampleContent/HomeStore/CREDITS.md), [ElectroStore](src/Core/Modules/VibeCommerce.Module.SampleData/SampleContent/ElectroStore/CREDITS.md), [Restaurant](src/Core/Modules/VibeCommerce.Module.SampleData/SampleContent/Restaurant/CREDITS.md). Use your own photos for a real store.

Copyright 2026 Ngô Thanh Tùng (Tony Woo). VibeCommerce is a heavily modified version of an open-source project, Copyright 2016 Nguyễn Lê Quỳnh Thiện, also under the Apache License 2.0.

---

## Tiếng Việt

[English](#vibecommerce) · **Tiếng Việt**

Phần mềm cửa hàng online bạn tự vận hành: trang bán hàng cho khách, trang quản trị cho bạn và app máy bán hàng cho quầy.
Có sẵn sáu giao diện, **Green Store** (rau củ quả), **Fashion Store** (thời trang), **Beauty Store** (mỹ phẩm), **Home Store** (nội thất), **Electro Store** (điện máy, điện tử) và **Vibe**, bằng tiếng Việt, Anh, Nhật và Hàn. Giá mặc định tính bằng USD; trang thiết lập lần đầu cho chọn 10 loại tiền tệ, và khách có thể xem giá bằng các tiền tệ khác theo tỷ giá bạn đặt.

### Gồm những gì

| Phần | Là gì | Địa chỉ trên máy bạn |
|---|---|---|
| **Cửa hàng** | Nơi khách xem sản phẩm, đặt hàng, thanh toán | https://localhost:7100 |
| **Trang quản trị** | Nơi bạn quản lý sản phẩm, kho, đơn hàng, khách hàng và nội dung | http://localhost:5173 |
| **Cửa hàng Next.js** | Cửa hàng thứ hai, chạy trên API cửa hàng | http://localhost:3000 |
| **Cửa hàng Nuxt** | Vẫn cửa hàng thứ hai đó, viết bằng Nuxt (Vue): chọn bản nhóm bạn quen dùng | http://localhost:3001 |
| **API cửa hàng** | API JSON cho cửa hàng riêng hoặc app di động của bạn | https://localhost:7300/docs |
| **Máy bán hàng (POS)** | App desktop bán tại quầy hoặc nhà hàng, có API riêng | https://localhost:7400/docs |
| **Cơ sở dữ liệu** | PostgreSQL, lưu toàn bộ dữ liệu | chạy bằng Docker |

### Chạy thử trên máy

Cần cài [Docker](https://www.docker.com/products/docker-desktop/), [.NET 11 SDK](https://dotnet.microsoft.com/download/dotnet/11.0) và [Node.js 22+](https://nodejs.org).
Mở terminal ở thư mục này (trên Windows dùng Git Bash hoặc WSL) rồi chạy:

```bash
# Database
docker run -d --name vibe-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=vibecommerce -p 5432:5432 postgres:17

# Chuỗi kết nối
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "Host=localhost;Port=5432;Database=vibecommerce;Username=postgres;Password=postgres" --project src/Core/VibeCommerce.Migrations

# Chứng chỉ HTTPS cho localhost
dotnet dev-certs https --trust

# Tạo bảng trong database và bật tất cả (Ctrl+C để tắt)
./scripts/dev.sh --migrate
```

1. Mở trang quản trị http://localhost:5173, đăng nhập bằng **admin@vibecommerce.com** / **1qazZAQ!**
2. Với database mới, phần thiết lập tự mở (mặc định bằng tiếng Anh, chọn tiếng Việt ngay ở bước đầu): ngôn ngữ, dữ liệu mẫu, giao diện, múi giờ, rồi các bước tuỳ chọn có thể bỏ qua.
3. Mở cửa hàng https://localhost:7100.

Những lần sau chỉ cần `./scripts/dev.sh`. Mật khẩu mặc định chỉ dùng được trên máy dev.

### Tài liệu

| Tài liệu | Nội dung |
|---|---|
| [Cài và chạy](https://ngothanhtung.github.io/vibecommerce/docs/guide/?lang=vi#install) | Chạy dự án trên máy, lỗi thường gặp |
| [Đưa lên server](https://ngothanhtung.github.io/vibecommerce/docs/guide/?lang=vi#server) | Đưa lên máy chủ Linux (VPS); file cấu hình máy chủ nằm trong [`deploy/`](deploy) |
| [Mô tả hệ thống](https://ngothanhtung.github.io/vibecommerce/?lang=vi) | Kiến trúc, luồng nghiệp vụ, công nghệ và cách mở rộng (tiếng Việt và tiếng Anh) |
| [Tài liệu API](https://ngothanhtung.github.io/vibecommerce/docs/api/?lang=vi) | Tài liệu kiểu OpenAPI của API cửa hàng, quản trị và bán tại quầy |
| [Hướng dẫn chi tiết](https://ngothanhtung.github.io/vibecommerce/docs/guide/?lang=vi) | Cách dùng cửa hàng, máy bán hàng, cổng người bán và người giao hàng, hãng vận chuyển, giao diện |

### Làm việc cùng trợ lý AI

[CLAUDE.md](CLAUDE.md) giới thiệu dự án cho các trợ lý lập trình AI như Claude Code: cấu trúc, quy ước và các lệnh cần dùng.
Hãy bảo trợ lý đọc file này trước.

### Giấy phép

**Dùng thương mại miễn phí.** VibeCommerce phát hành theo [Giấy phép Apache 2.0](LICENSE): bạn được dùng để kinh doanh, sửa đổi, bán lại hoặc bán dịch vụ dựa trên phần mềm này, không phải trả tiền hay xin phép.

- Khi đưa mã nguồn hoặc bản đã sửa cho người khác, hãy gửi kèm [LICENSE](LICENSE), giữ các ghi chú bản quyền và ghi rõ những file đã sửa.
- Phần mềm được cung cấp nguyên trạng, không có bảo hành.
- Ảnh mẫu có giấy phép riêng, ghi trong `CREDITS.md` của từng bộ: [GreenStore](src/Core/Modules/VibeCommerce.Module.SampleData/SampleContent/GreenStore/CREDITS.md), [FashionStore](src/Core/Modules/VibeCommerce.Module.SampleData/SampleContent/FashionStore/CREDITS.md), [BeautyStore](src/Core/Modules/VibeCommerce.Module.SampleData/SampleContent/BeautyStore/CREDITS.md), [HomeStore](src/Core/Modules/VibeCommerce.Module.SampleData/SampleContent/HomeStore/CREDITS.md), [ElectroStore](src/Core/Modules/VibeCommerce.Module.SampleData/SampleContent/ElectroStore/CREDITS.md), [Restaurant](src/Core/Modules/VibeCommerce.Module.SampleData/SampleContent/Restaurant/CREDITS.md). Cửa hàng thật nên dùng ảnh của mình.

Bản quyền 2026 Ngô Thanh Tùng (Tony Woo). VibeCommerce được sửa đổi nhiều từ một dự án mã nguồn mở, bản quyền 2016 Nguyễn Lê Quỳnh Thiện, cũng theo Giấy phép Apache 2.0.
