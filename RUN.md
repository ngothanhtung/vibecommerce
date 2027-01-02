# Chạy VibeCommerce trên máy dev

Đưa lên server: xem [DEPLOMENT.md](DEPLOMENT.md). Chi tiết từng phần: xem [hướng dẫn chi tiết](https://ngothanhtung.github.io/vibecommerce/docs/huong-dan/?lang=vi) (file `docs/huong-dan/index.html`).

## 1. Cài sẵn

- [.NET SDK 11.0](https://dotnet.microsoft.com/download/dotnet/11.0)
- [Node.js 22](https://nodejs.org) trở lên
- [Docker](https://www.docker.com/products/docker-desktop/) (để chạy PostgreSQL)

## 2. Chuẩn bị (chỉ làm một lần)

Chạy ở thư mục gốc của dự án:

```bash
# Database
docker run -d --name vibe-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=vibecommerce -p 5432:5432 postgres:17

# Chuỗi kết nối, dùng chung cho mọi phần
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "Host=localhost;Port=5432;Database=vibecommerce;Username=postgres;Password=postgres" --project src/Core/VibeCommerce.Migrations

# Chứng chỉ HTTPS cho localhost
dotnet dev-certs https --trust
```

## 3. Chạy

### Chạy tất cả

```bash
./scripts/dev.sh --migrate
```

Lệnh này tạo hoặc cập nhật database rồi bật tất cả (trừ app máy bán hàng). Nhấn **Ctrl+C** để tắt. Những lần sau chỉ cần `./scripts/dev.sh`; thêm `--migrate` khi vừa lấy code mới về.

| Trang | Địa chỉ |
|---|---|
| Cửa hàng | https://localhost:7100 |
| Trang quản trị | http://localhost:5173 |
| Cửa hàng Next.js | http://localhost:3000 |
| Cửa hàng Nuxt | http://localhost:3001 |
| Tài liệu API quản trị | https://localhost:7200/docs |
| Tài liệu API cửa hàng | https://localhost:7300/docs |
| Tài liệu API máy bán hàng | https://localhost:7400/docs |

Đăng nhập trang quản trị: **`admin@vibecommerce.com`** / **`1qazZAQ!`** (mật khẩu này chỉ dùng được trên máy dev).

### Chỉ chạy một phần

API mà phần đó cần sẽ tự bật theo.

**Cửa hàng** (https://localhost:7100)

```bash
./scripts/dev.sh store
```

**Trang quản trị** (http://localhost:5173)

```bash
./scripts/dev.sh admin
```

**Cửa hàng Next.js** (http://localhost:3000)

```bash
./scripts/dev.sh next
```

**Cửa hàng Nuxt** (http://localhost:3001)

```bash
./scripts/dev.sh nuxt
```

**App máy bán hàng** (mở cửa sổ riêng, cần cài [Rust](https://rustup.rs))

```bash
./scripts/dev.sh pos
```

**Chỉ 3 API** (quản trị, cửa hàng, máy bán hàng)

```bash
./scripts/dev.sh api
```

**Nhiều phần cùng lúc:** ghi các tên cạnh nhau. `all` là tất cả, trừ app máy bán hàng.

```bash
./scripts/dev.sh store admin     # cửa hàng + trang quản trị
./scripts/dev.sh all pos         # tất cả + app máy bán hàng
```

### Windows

Chạy script trong Git Bash hoặc WSL, hoặc mở mỗi lệnh sau trong một terminal:

```bash
dotnet run --project src/Core/VibeCommerce.Migrations                   # chạy xong rồi mới chạy các lệnh dưới
dotnet run --project src/FrontStoreWeb/VibeCommerce.FrontStoreWeb       # cửa hàng
dotnet run --project src/BackOfficeApi/VibeCommerce.BackOfficeApi       # API quản trị
cd src/BackOfficeWeb && npm install && npm run dev                      # trang quản trị
```

## 4. Thiết lập lần đầu

Với database mới, trang quản trị tự mở phần **Thiết lập cửa hàng** ngay sau khi đăng nhập: ngôn ngữ, dữ liệu mẫu, giao diện, múi giờ, mật khẩu, thanh toán, email. Bước không bắt buộc có nút **Bỏ qua**.

Mở lại sau này: **Hệ thống > Chạy lại thiết lập** (mở thẳng bước cần sửa, thoát lúc nào cũng được). Chỉ nạp dữ liệu mẫu: **Hệ thống > Dữ liệu mẫu**.

> Nạp dữ liệu mẫu **xoá toàn bộ** sản phẩm, đơn hàng và nội dung đang có.

## 5. Test

```bash
dotnet test VibeCommerce.sln     # cần Docker đang chạy
```

## 6. Lỗi thường gặp

| Lỗi | Cách xử lý |
|---|---|
| `A compatible .NET SDK was not found` | Cài .NET SDK 11.0 |
| Không kết nối được database | Chạy `docker start vibe-pg` |
| Cổng 5432 đang bận | Đổi `-p 5432:5432` thành `-p 5433:5432` và đặt `Port=5433` trong chuỗi kết nối |
| `relation "t_vibecommerce_core_app_settings" does not exist` | Chạy lại với `--migrate` |
| `function unaccent(...) does not exist` | Tài khoản database không đủ quyền: dùng tài khoản superuser chạy `CREATE EXTENSION unaccent;` |
| Trình duyệt cảnh báo chứng chỉ | Chạy `dotnet dev-certs https --trust` rồi mở lại trình duyệt |
| `Invalid modules.json: ... depends on ...` | Thêm module còn thiếu vào `modules.json` và `ProjectReference` của host |
| In PDF báo lỗi không mở được trình duyệt | Cài Google Chrome |
