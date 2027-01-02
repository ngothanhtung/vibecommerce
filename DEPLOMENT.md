# Triển khai VibeCommerce lên VPS Linux

Hướng dẫn này đưa toàn bộ hệ thống lên một VPS Linux x64: PostgreSQL, các service .NET chạy bằng systemd và Caddy lo HTTPS. File mẫu nằm trong thư mục `deploy/`. Cách chạy trên máy dev xem `RUN.md`.

Lệnh trong bài viết cho **Debian 13**. Khác biệt trên Ubuntu được ghi tại chỗ.

- [1. Mô hình](#1-mô-hình)
- [2. Chuẩn bị](#2-chuẩn-bị)
- [3. Cài đặt lần đầu](#3-cài-đặt-lần-đầu)
- [4. Việc cần làm ngay sau khi chạy](#4-việc-cần-làm-ngay-sau-khi-chạy)
- [5. Cập nhật phiên bản](#5-cập-nhật-phiên-bản)
- [6. Quay lại bản cũ](#6-quay-lại-bản-cũ)
- [7. Sao lưu và phục hồi](#7-sao-lưu-và-phục-hồi)
- [8. Cửa hàng Next.js hoặc Nuxt (tuỳ chọn)](#8-cửa-hàng-nextjs-hoặc-nuxt-tuỳ-chọn)
- [9. App máy bán hàng POS (tuỳ chọn)](#9-app-máy-bán-hàng-pos-tuỳ-chọn)
- [10. Xử lý lỗi](#10-xử-lý-lỗi)

## 1. Mô hình

| Thành phần | Tên miền ví dụ | Cổng nội bộ | Service | Cần khi |
|---|---|---|---|---|
| Cửa hàng (FrontStoreWeb) | `shop.example.vn` | 5100 | `vibecommerce-frontstore` | Luôn cần |
| Trang quản trị (API + frontend tĩnh) | `admin.example.vn` | 5200 | `vibecommerce-backoffice` | Luôn cần |
| API cửa hàng (FrontStoreApi) | `api.example.vn` | 5300 | `vibecommerce-storeapi` | Có Next.js, Nuxt hoặc app di động |
| API bán tại quầy (FrontStorePosApi) | `pos.example.vn` | 5400 | `vibecommerce-posapi` | Có máy bán hàng POS |

Các service chỉ nghe ở `127.0.0.1`; từ ngoài vào phải qua Caddy. Tất cả dùng chung một database và một thư mục ảnh, nên luôn chạy **cùng một phiên bản**.

Thư mục trên server:

| Đường dẫn | Nội dung |
|---|---|
| `/opt/vibecommerce/` | Chương trình, thay mới mỗi lần cập nhật |
| `/var/lib/vibecommerce/user-content/` | Ảnh đã tải lên (**cần sao lưu**) |
| `/var/lib/vibecommerce/keys/` | Khoá mã hoá phiên đăng nhập (**cần sao lưu**) |
| `/etc/vibecommerce/vibecommerce.env` | Cấu hình và mật khẩu (**cần sao lưu**, không commit) |

## 2. Chuẩn bị

- **VPS** Linux x64, đăng nhập SSH bằng user có quyền `sudo`.
- **DNS:** trỏ bản ghi A của các tên miền sẽ dùng về IP của VPS. Caddy chỉ lấy được chứng chỉ HTTPS khi DNS đã trỏ đúng và cổng 80, 443 đã mở.
- **Máy build** (máy dev hoặc CI): .NET SDK 11.0.100 trở lên trong nhánh 11.0, Node.js 22 và mã nguồn. VPS không cần SDK.
- **Hộp thư SMTP** dùng cổng 587 hoặc 465, tên đăng nhập là địa chỉ email.

## 3. Cài đặt lần đầu

### 3.1. Cài phần mềm trên VPS

```bash
sudo apt update
sudo apt install -y postgresql caddy rsync curl ca-certificates tzdata libicu76 chromium fonts-noto-core

# ASP.NET Core Runtime 11
curl -fsSL https://dot.net/v1/dotnet-install.sh -o /tmp/dotnet-install.sh
sudo bash /tmp/dotnet-install.sh --channel 11.0 --runtime aspnetcore --install-dir /usr/share/dotnet
sudo ln -sf /usr/share/dotnet/dotnet /usr/bin/dotnet
dotnet --list-runtimes    # phải có Microsoft.AspNetCore.App 11.0.x
```

Chromium dùng để in hoá đơn và phiếu kho ra PDF.

**Ubuntu:** tên gói `libicu` khác theo phiên bản (`apt-cache search libicu`). Gói `chromium` của Ubuntu là bản snap, dễ lỗi khi chạy từ service; nên cài Google Chrome bản `.deb` và đặt `Pdf__ChromiumPath=/usr/bin/google-chrome-stable` ở bước 3.4.

### 3.2. Tường lửa

```bash
sudo apt install -y ufw
sudo ufw allow OpenSSH      # làm trước khi bật; SSH dùng cổng khác 22 thì mở đúng cổng đó
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

Không mở cổng 5432 và 5100–5400.

### 3.3. User, thư mục và database

```bash
sudo useradd --system --home-dir /var/lib/vibecommerce --shell /usr/sbin/nologin vibecommerce
sudo mkdir -p /opt/vibecommerce /etc/vibecommerce /var/lib/vibecommerce/{user-content,keys}
sudo chown -R vibecommerce:vibecommerce /var/lib/vibecommerce
sudo chmod 700 /var/lib/vibecommerce/keys

openssl rand -hex 24        # tạo mật khẩu database, dùng cho lệnh dưới và bước 3.4
sudo -u postgres createuser --pwprompt vibecommerce
sudo -u postgres createdb --owner vibecommerce vibecommerce
sudo -u postgres psql -d vibecommerce -c 'CREATE EXTENSION IF NOT EXISTS unaccent;'
```

Dùng mật khẩu chỉ có chữ và số như lệnh trên tạo ra: file env được cả systemd và bash đọc, ký tự như `$`, `"`, `\` có thể bị hiểu khác nhau.

### 3.4. File cấu hình

Từ máy build, chép thư mục `deploy/` lên server:

```bash
rsync -av deploy/ user@IP_VPS:~/vibe-deploy/
```

Trên VPS:

```bash
sudo install -m 640 -o root -g vibecommerce ~/vibe-deploy/vibecommerce.env.example /etc/vibecommerce/vibecommerce.env
sudo nano /etc/vibecommerce/vibecommerce.env
```

| Khoá | Giá trị |
|---|---|
| `ConnectionStrings__DefaultConnection` | Thay `CHANGE_ME` bằng mật khẩu database |
| `Storage__LocalPath` | Giữ `/var/lib/vibecommerce/user-content` |
| `FrontStore__BaseUrl` | `https://shop.example.vn` |
| `BackOffice__BaseUrl` | `https://admin.example.vn`. Thiếu thì không gửi được email mời nhân sự và đặt lại mật khẩu nhân sự |
| `Admin__InitialPassword` | Mật khẩu đầu tiên của admin: ít nhất 8 ký tự, có chữ và số, chỉ dùng chữ và số |
| `PosApi__PublicUrl` | `https://pos.example.vn`; không dùng POS thì xoá dòng này |
| `Pdf__ChromiumPath` | `/usr/bin/chromium` |
| `FrontStoreApi__AllowedOrigins__0` | Chỉ đặt khi muốn giới hạn web được gọi API, ví dụ `https://www.example.vn` |
| `FrontStoreApi__StorefrontKey` | Chỉ khi dùng Next.js hoặc Nuxt: khoá tạo bằng `openssl rand -hex 32` (xem mục 8) |
| `FrontStoreApi__StorefrontUrl` | Chỉ khi dùng Next.js (`http://127.0.0.1:3000`) hoặc Nuxt (`http://127.0.0.1:3001`), để thay đổi trong trang quản trị hiện ngay trên web. Chạy cả hai thì ngăn cách bằng dấu `;` |
| `FrontStoreApi__PasswordResetUrl` | Chỉ khi dùng Next.js hoặc Nuxt: `https://www.example.vn/reset-password` |
| `Authentication__Google__…`, `Authentication__Facebook__…` | Chỉ khi cho khách đăng nhập bằng Google, Facebook |

### 3.5. Build và chép lên server

Trên máy build, từ thư mục gốc của repo:

```bash
./deploy/publish.sh
rsync -az --delete artifacts/ user@IP_VPS:~/vibe-release/
```

`artifacts/` gồm `backoffice`, `backoffice-web`, `frontstore`, `storeapi`, `posapi`, `migrations`. VPS dùng chip ARM thì build bằng `RID=linux-arm64 ./deploy/publish.sh`.

Trên VPS:

```bash
sudo rsync -a --chown=root:root --chmod=D755,F644 ~/vibe-release/ /opt/vibecommerce/
```

### 3.6. Tạo bảng và dữ liệu hệ thống

```bash
sudo -u vibecommerce bash -c 'set -a; . /etc/vibecommerce/vibecommerce.env; set +a; cd /opt/vibecommerce/migrations && dotnet VibeCommerce.Migrations.dll'
```

Dòng cuối phải là `Done.`, và phía trên có dòng `The administrator's password is now Admin:InitialPassword`. Nếu thấy `WARNING: the administrator still has the default password`, hãy điền `Admin__InitialPassword` rồi chạy lại. Lệnh này chạy lại nhiều lần được: chỉ áp migration mới và thêm dữ liệu còn thiếu.

### 3.7. Bật service

```bash
sudo cp ~/vibe-deploy/systemd/*.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now vibecommerce-frontstore vibecommerce-backoffice
# Chỉ khi cần:
sudo systemctl enable --now vibecommerce-storeapi
sudo systemctl enable --now vibecommerce-posapi

systemctl status 'vibecommerce-*' --no-pager
```

### 3.8. Caddy và HTTPS

```bash
sudo cp ~/vibe-deploy/Caddyfile /etc/caddy/Caddyfile
sudo nano /etc/caddy/Caddyfile      # đổi tên miền, xoá khối api / pos nếu không dùng
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

### 3.9. Kiểm tra

```bash
curl -I https://shop.example.vn                      # 200
curl -I https://admin.example.vn                     # 200
curl https://admin.example.vn/api/admin-shell/me -o /dev/null -w '%{http_code}\n'   # 401: API chạy, chưa đăng nhập
curl -I https://api.example.vn/docs                  # nếu dùng Store API
curl https://pos.example.vn/pos/v1/health            # nếu dùng POS: "status":"ok"
```

## 4. Việc cần làm ngay sau khi chạy

### 4.1. Đăng nhập admin

1. Mở `https://admin.example.vn`, đăng nhập `admin@vibecommerce.com` bằng mật khẩu đã đặt ở `Admin__InitialPassword`. Mật khẩu mặc định trong mã nguồn bị từ chối trên server.
2. Phần **Thiết lập cửa hàng** tự mở ở lần đăng nhập đầu tiên. Cửa hàng thật nên chọn **Cửa hàng trống** ở bước dữ liệu và chỉ bật cổng thanh toán đã có khoá thật.
3. Vào menu tài khoản > **Bảo mật tài khoản**, bật xác thực hai bước.
4. Xoá dòng `Admin__InitialPassword` khỏi `/etc/vibecommerce/vibecommerce.env`. Chương trình migration chỉ thay mật khẩu mặc định, không bao giờ đổi mật khẩu bạn đã đặt.
5. Tạo tài khoản riêng cho từng người ở **Hệ thống > Nhân sự**.

### 4.2. Cấu hình email

Vào **Hệ thống > Cài đặt > Email gửi đi**, điền máy chủ SMTP, lưu, rồi bấm **Gửi thử**. Có hiệu lực ngay, không cần khởi động lại.

- Tên đăng nhập cũng là địa chỉ người gửi, nên phải là một email.
- Gmail: máy chủ `smtp.gmail.com`, cổng 587, dùng mật khẩu ứng dụng.

### 4.3. Thiết lập cửa hàng

Trong trang quản trị, nhóm **Hệ thống**: giao diện, thanh toán, vận chuyển, thuế, quốc gia, ngôn ngữ. Kiểm tra từng cổng thanh toán đang bật đã dùng khoá thật, không phải khoá thử nghiệm. Cấu hình GHN, GrabExpress và webhook xem [hướng dẫn chi tiết](https://ngothanhtung.github.io/vibecommerce/docs/huong-dan/?lang=vi#van-chuyen).

> **Không bấm nạp "Dữ liệu mẫu" khi cửa hàng đã có dữ liệu thật.** Chức năng này xoá và thay dữ liệu hiện có.

## 5. Cập nhật phiên bản

Cửa hàng ngừng trong lúc chép file và chạy migration, nên chọn giờ vắng khách và lúc không có ca POS đang bán.

**Trên máy build:**

```bash
./deploy/publish.sh
rsync -az --delete artifacts/ user@IP_VPS:~/vibe-release/
```

**Trên VPS**, lưu script sau thành `~/vibe-update.sh`:

```bash
#!/usr/bin/env bash
set -euo pipefail
APP=/opt/vibecommerce
PARTS="backoffice backoffice-web frontstore storeapi posapi migrations"
for p in $PARTS; do [ -d "$HOME/vibe-release/$p" ] || { echo "Thiếu $p"; exit 1; }; done

# Chỉ bật lại những service đang chạy
SERVICES=$(systemctl list-units 'vibecommerce-*.service' --state=active --plain --no-legend | awk '{print $1}')
[ -n "$SERVICES" ] || { echo "Không có service nào đang chạy"; exit 1; }

sudo systemctl stop $SERVICES

# Sao lưu database, giữ bản chương trình cũ
sudo install -d -m 700 -o postgres -g postgres /var/backups/vibecommerce
sudo -u postgres pg_dump -Fc -f "/var/backups/vibecommerce/truoc-cap-nhat-$(date +%F-%H%M).dump" vibecommerce
sudo mkdir -p "$APP/previous"
for p in $PARTS; do
  if [ -d "$APP/$p" ]; then sudo rsync -a --delete "$APP/$p/" "$APP/previous/$p/"; fi
  sudo rsync -a --delete --chown=root:root --chmod=D755,F644 "$HOME/vibe-release/$p/" "$APP/$p/"
done

sudo -u vibecommerce bash -c 'set -a; . /etc/vibecommerce/vibecommerce.env; set +a; cd /opt/vibecommerce/migrations && dotnet VibeCommerce.Migrations.dll'

sudo systemctl start $SERVICES
systemctl --no-pager status $SERVICES | grep -E '●|Active:'
```

Chạy `bash ~/vibe-update.sh`, rồi kiểm tra lại như bước 3.9. Script dừng ngay khi có lỗi và **để service ở trạng thái tắt**: sửa lỗi rồi bật lại, hoặc quay lại bản cũ theo mục 6.

Nếu bản mới có thay đổi trong `deploy/` (service, Caddyfile, file env mẫu), cập nhật các file đó trên server bằng tay.

## 6. Quay lại bản cũ

```bash
sudo systemctl stop 'vibecommerce-*'
for p in backoffice backoffice-web frontstore storeapi posapi migrations; do
  sudo rsync -a --delete "/opt/vibecommerce/previous/$p/" "/opt/vibecommerce/$p/"
done
```

- **Bản mới không có migration, hoặc chỉ thêm bảng / cột mà bản cũ chạy được:** bật lại service là xong.
- **Migration làm bản cũ không chạy được:** phục hồi database từ bản `truoc-cap-nhat-…` theo mục 7. Mọi đơn hàng phát sinh sau lúc sao lưu sẽ mất.

```bash
sudo systemctl start vibecommerce-frontstore vibecommerce-backoffice   # thêm storeapi, posapi nếu dùng
```

## 7. Sao lưu và phục hồi

Lưu thành `/usr/local/bin/vibe-backup.sh` và chạy `sudo chmod 755` cho file:

```bash
#!/usr/bin/env bash
set -euo pipefail
DIR=/var/backups/vibecommerce
DAY=$(date +%F)
umask 077
install -d -m 700 -o postgres -g postgres "$DIR"
runuser -u postgres -- pg_dump -Fc -f "$DIR/db-$DAY.dump" vibecommerce
tar -czf "$DIR/files-$DAY.tar.gz" /var/lib/vibecommerce/user-content /var/lib/vibecommerce/keys /etc/vibecommerce
find "$DIR" -type f -mtime +14 -delete
```

Chạy 2 giờ sáng mỗi ngày:

```bash
echo '0 2 * * * root /usr/local/bin/vibe-backup.sh' | sudo tee /etc/cron.d/vibecommerce-backup
```

Chép `/var/backups/vibecommerce` ra **nơi khác ngoài VPS** (ví dụ bằng `rclone`). Bản sao lưu có mật khẩu và thông tin khách hàng, nên nơi lưu phải được bảo vệ.

**Phục hồi database** (thay toàn bộ dữ liệu hiện tại):

```bash
sudo systemctl stop 'vibecommerce-*'
sudo -u postgres dropdb vibecommerce
sudo -u postgres createdb --owner vibecommerce vibecommerce
sudo -u postgres pg_restore -d vibecommerce /var/backups/vibecommerce/db-YYYY-MM-DD.dump
```

**Phục hồi ảnh, khoá và cấu hình:** `sudo tar -xzpf /var/backups/vibecommerce/files-YYYY-MM-DD.tar.gz -C /`. Sau đó bật lại service.

Nên thử phục hồi trên một máy khác ít nhất một lần trước khi mở bán.

## 8. Cửa hàng Next.js hoặc Nuxt (tuỳ chọn)

Hai bản có cùng tính năng, giao diện và địa chỉ trang, nên chỉ cần chọn **một** bản: Next.js (React) hoặc Nuxt (Vue).

Cần `vibecommerce-storeapi` đang chạy và `api.example.vn` truy cập được từ ngoài. Ví dụ dưới đặt web ở `www.example.vn`. Cài Node.js 22 trên VPS sao cho có `/usr/bin/node` (ví dụ từ kho NodeSource).

### 8.1. Next.js (cổng nội bộ 3000)

1. Từ máy build, chép mã nguồn:

   ```bash
   rsync -az --delete --exclude node_modules --exclude .next --exclude .certs --exclude '.env*' \
     src/HeadlessWebClients/FrontStoreWebNextjs/ user@IP_VPS:~/vibe-nextjs/
   ```

2. Trên VPS, tạo `~/vibe-nextjs/.env.production`:

   ```bash
   STORE_API_URL=https://api.example.vn
   SITE_URL=https://www.example.vn
   NEXT_PUBLIC_SITE_NAME=Tên cửa hàng
   STOREFRONT_KEY=giá trị của FrontStoreApi__StorefrontKey
   ```

3. Build rồi chép vào chỗ chạy. Bước build có gọi Store API, nên API phải đang chạy:

   ```bash
   (cd ~/vibe-nextjs && npm ci && npm run build)
   sudo rsync -a --delete --chown=vibecommerce:vibecommerce ~/vibe-nextjs/ /opt/vibecommerce/nextjs/
   ```

4. Tạo `/etc/systemd/system/vibecommerce-nextjs.service`:

   ```ini
   [Unit]
   Description=VibeCommerce Next.js storefront
   After=network.target vibecommerce-storeapi.service

   [Service]
   WorkingDirectory=/opt/vibecommerce/nextjs
   ExecStart=/usr/bin/node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3000
   User=vibecommerce
   Group=vibecommerce
   Restart=always
   RestartSec=5
   Environment=NODE_ENV=production

   [Install]
   WantedBy=multi-user.target
   ```

5. Thêm vào `/etc/caddy/Caddyfile`:

   ```caddyfile
   www.example.vn {
   	encode zstd gzip
   	reverse_proxy 127.0.0.1:3000
   }
   ```

6. Bật lên:

   ```bash
   sudo systemctl daemon-reload
   sudo systemctl enable --now vibecommerce-nextjs
   sudo systemctl reload caddy
   ```

Khi cập nhật: làm lại bước 1 và 3, rồi `sudo systemctl restart vibecommerce-nextjs`.

### 8.2. Nuxt (cổng nội bộ 3001)

1. Từ máy build, chép mã nguồn:

   ```bash
   rsync -az --delete --exclude node_modules --exclude .nuxt --exclude .output --exclude .cache --exclude .certs --exclude .env \
     src/HeadlessWebClients/FrontStoreWebNuxtjs/ user@IP_VPS:~/vibe-nuxtjs/
   ```

2. Build ngay trên VPS (thư viện xử lý ảnh khác nhau theo hệ điều hành, nên bản build trên macOS hoặc Windows không chạy được ở đây), rồi chép phần chạy. Bước build không cần API:

   ```bash
   (cd ~/vibe-nuxtjs && npm ci && npm run build)
   sudo rsync -a --delete --chown=vibecommerce:vibecommerce ~/vibe-nuxtjs/.output/ /opt/vibecommerce/nuxtjs/
   ```

3. Tạo `/etc/vibecommerce/nuxtjs.env`. File này được đọc khi service khởi động: sửa xong chỉ cần restart, không phải build lại.

   ```bash
   STORE_API_URL=https://api.example.vn
   SITE_URL=https://www.example.vn
   SITE_NAME="Tên cửa hàng"
   STOREFRONT_KEY=giá trị của FrontStoreApi__StorefrontKey
   HOST=127.0.0.1
   PORT=3001
   IMAGE_CACHE_DIR=/var/cache/vibecommerce-nuxtjs
   ```

   ```bash
   sudo chown root:vibecommerce /etc/vibecommerce/nuxtjs.env && sudo chmod 640 /etc/vibecommerce/nuxtjs.env
   ```

4. Tạo `/etc/systemd/system/vibecommerce-nuxtjs.service`:

   ```ini
   [Unit]
   Description=VibeCommerce Nuxt storefront
   After=network.target vibecommerce-storeapi.service

   [Service]
   WorkingDirectory=/opt/vibecommerce/nuxtjs
   ExecStart=/usr/bin/node server/index.mjs
   EnvironmentFile=/etc/vibecommerce/nuxtjs.env
   Environment=NODE_ENV=production
   User=vibecommerce
   Group=vibecommerce
   # Thư mục /var/cache/vibecommerce-nuxtjs giữ ảnh đã thu nhỏ; xoá đi thì ảnh được tạo lại.
   CacheDirectory=vibecommerce-nuxtjs
   Restart=always
   RestartSec=5

   [Install]
   WantedBy=multi-user.target
   ```

5. Thêm vào `/etc/caddy/Caddyfile`:

   ```caddyfile
   www.example.vn {
   	encode zstd gzip
   	reverse_proxy 127.0.0.1:3001
   }
   ```

6. Bật lên:

   ```bash
   sudo systemctl daemon-reload
   sudo systemctl enable --now vibecommerce-nuxtjs
   sudo systemctl reload caddy
   ```

Khi cập nhật: làm lại bước 1 và 2, rồi `sudo systemctl restart vibecommerce-nuxtjs`.

### 8.3. Chung cho cả hai bản

**Khoá chung `STOREFRONT_KEY`:** Store API giới hạn số yêu cầu theo IP, mà web này gọi API từ server nên mọi khách có chung một IP. Khoá này cho API biết IP thật của từng khách. Giá trị phải giống `FrontStoreApi__StorefrontKey` trong file env (sửa xong thì chạy `sudo systemctl restart vibecommerce-storeapi`). Thiếu khoá thì khi đông khách sẽ gặp lỗi 429.

**Trang lưu sẵn:** web lưu sẵn các trang và chỉ dựng lại khi dữ liệu đổi. Store API báo cho nó qua `FrontStoreApi__StorefrontUrl`, kèm khoá chung ở trên. Thiếu một trong hai thì thay đổi giá, nội dung hiện chậm: tới 1 phút khi không có khoá, tới 5 phút khi có khoá mà thiếu địa chỉ. Chỉ chạy một tiến trình cho mỗi web.

## 9. App máy bán hàng POS (tuỳ chọn)

1. Bật `vibecommerce-posapi`, khối `pos.example.vn` trong Caddyfile và `PosApi__PublicUrl` trong file env.
2. Tạo bản cài: đẩy tag `pos-vX.Y.Z` lên GitHub. Workflow `pos-release.yml` tạo bản nháp trong GitHub Releases với bản cài cho Windows, macOS và Linux.
3. Trong trang quản trị, tạo máy ở **Bán hàng > Bán tại quầy > Máy bán hàng**, lấy mã ghép (hết hạn sau 10 phút) rồi nhập vào app.

**Tự cập nhật app** cần khoá ký, tạo một lần trước bản phát hành đầu tiên:

```bash
cd src/FrontStorePos && npm run tauri signer generate -- -w ~/.tauri/vibe-pos.key
```

| Nơi đặt trên GitHub | Tên | Giá trị |
|---|---|---|
| Secret | `TAURI_SIGNING_PRIVATE_KEY` | Khoá riêng |
| Secret | `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Mật khẩu của khoá |
| Variable | `POS_UPDATER_PUBKEY` | Khoá công khai |
| Variable | `POS_UPDATER_ENDPOINT` | `https://pos.example.vn/releases/latest.json` |

Cất một bản sao khoá riêng ở nơi an toàn: mất khoá thì mọi máy đã cài phải cài lại bằng tay.

Sau mỗi lần phát hành, tải artifact `pos-releases-pos-vX.Y.Z` của workflow, giải nén lấy file `.tar.gz`, chép lên VPS và chạy:

```bash
sudo tar -xzf pos-releases-pos-vX.Y.Z.tar.gz -C /opt/vibecommerce/
```

Xem thêm [ký mã cho macOS, Windows](https://ngothanhtung.github.io/vibecommerce/docs/huong-dan/?lang=vi#pos-release) và [cài máy in](https://ngothanhtung.github.io/vibecommerce/docs/huong-dan/?lang=vi#may-in).

## 10. Xử lý lỗi

Xem log trước:

```bash
journalctl -u vibecommerce-frontstore -n 100 --no-pager    # đổi tên service cần xem
journalctl -u vibecommerce-backoffice -f                   # theo dõi trực tiếp
journalctl -u caddy -n 100 --no-pager
```

| Hiện tượng | Cách xử lý |
|---|---|
| Đăng nhập admin báo còn dùng mật khẩu mặc định | Đặt `Admin__InitialPassword` trong file env rồi chạy lại migration (bước 3.6) |
| Trình duyệt báo 502 | Service chưa chạy hoặc đang khởi động lại liên tục: xem `systemctl status` và log của service đó |
| `relation "t_vibecommerce_core_app_settings" does not exist` | Chưa chạy migration (bước 3.6) |
| `function unaccent(...) does not exist` | Chạy lại lệnh `CREATE EXTENSION` ở bước 3.3 |
| `password authentication failed` | Mật khẩu trong file env không khớp với PostgreSQL |
| Service báo không tìm thấy framework `Microsoft.AspNetCore.App` | Chưa cài đúng runtime 11, kiểm tra `dotnet --list-runtimes` |
| Không có HTTPS | DNS chưa trỏ về VPS, hoặc cổng 80/443 bị chặn: xem log của Caddy |
| Đăng nhập xong lại bị đăng xuất, hoặc mất phiên sau mỗi lần khởi động lại | Phải vào bằng HTTPS; user `vibecommerce` phải ghi được vào `/var/lib/vibecommerce/keys` |
| Ảnh tải lên ở trang quản trị không hiện ở cửa hàng | Các service phải dùng chung `Storage__LocalPath`, và user `vibecommerce` phải ghi được vào đó |
| Không gửi được email | Kiểm tra bước 4.2 và cổng SMTP ra ngoài có bị nhà cung cấp VPS chặn không. Email mời nhân sự còn cần `BackOffice__BaseUrl` |
| In PDF lỗi `Failed to launch browser` hoặc `Pdf:ChromiumPath does not exist` | Kiểm tra đường dẫn Chromium trong file env |
| Chữ tiếng Việt trong PDF thành ô vuông | Cài `fonts-noto-core` |
| Đổi cài đặt ở trang quản trị nhưng cửa hàng chưa đổi | Khởi động lại `vibecommerce-frontstore`, rồi tìm lỗi kết nối PostgreSQL trong log |
