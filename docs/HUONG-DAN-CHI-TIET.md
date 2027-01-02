# Hướng dẫn chi tiết

Phần tra cứu thêm cho `RUN.md` (chạy trên máy dev) và `DEPLOMENT.md` (triển khai). Không cần đọc hết để chạy dự án.

- [Cấu trúc mã nguồn](#cấu-trúc-mã-nguồn)
- [Đăng nhập và API cửa hàng](#đăng-nhập-và-api-cửa-hàng)
- [Dữ liệu có sẵn và theme](#dữ-liệu-có-sẵn-và-theme)
- [Nhập và xuất sản phẩm bằng CSV](#nhập-và-xuất-sản-phẩm-bằng-csv)
- [Hoàn tiền](#hoàn-tiền)
- [Sửa trang quản trị hoặc CSS theme](#sửa-trang-quản-trị-hoặc-css-theme)
- [Máy bán hàng (POS)](#máy-bán-hàng-pos)
- [Phát hành app máy bán hàng](#phát-hành-app-máy-bán-hàng)
- [Cổng người bán và người giao hàng](#cổng-người-bán-và-người-giao-hàng)
- [Giao hàng GHN, GrabExpress và bản đồ](#giao-hàng-ghn-grabexpress-và-bản-đồ)

## Cấu trúc mã nguồn

Mã nguồn chia theo lớp module (mỗi host nạp module qua `modules.json`):

| Thư mục | Lớp | Nạp bởi |
|---|---|---|
| `src/Core/Modules` | Core: entity, dữ liệu, nghiệp vụ chung | mọi host |
| `src/BackOffice/Modules` | BackOffice: nghiệp vụ trang quản trị (service, view model), không controller | BackOfficeApi |
| `src/BackOfficeApi/Modules` | BackOfficeApi: controller API mỏng cho trang quản trị, gọi service của BackOffice | BackOfficeApi |
| `src/FrontStore/Modules` | FrontStore: nghiệp vụ phía khách mua hàng dùng chung (catalog, tài khoản khách, cổng thanh toán, wishlist, so sánh) | FrontStoreWeb và FrontStoreApi |
| `src/FrontStoreWeb/Modules` | FrontStoreWeb: controller MVC, view, view component | FrontStoreWeb |
| `src/FrontStoreWeb/Themes` | Theme: mỗi theme một project `VibeCommerce.Theme.<Tên>` (view, CSS, JS, ảnh xem trước) | FrontStoreWeb |
| `src/FrontStoreApi/Modules` | FrontStoreApi: controller API headless | FrontStoreApi |
| `src/FrontStorePosApi/Modules` | FrontStorePosApi: controller API máy bán hàng (thiết bị, thu ngân, bán, ca, hoá đơn) | FrontStorePosApi |

## Đăng nhập và API cửa hàng

Đăng nhập cửa hàng và trang quản trị là **hai phiên riêng** (cookie `.Vibe.Store` và `.Vibe.BackOffice`). Client của FrontStoreApi không dùng cookie: đăng nhập bằng `POST /store/v1/auth/login` rồi gửi `Authorization: Bearer {accessToken}`; khách chưa đăng nhập gửi header `X-Guest-Token` mà API trả về khi tạo khách. Đăng ký (`POST /store/v1/auth/register`), quên/đặt lại mật khẩu (`auth/forgot-password`, `auth/reset-password`) cần cấu hình gửi email; link trong email trỏ tới `FrontStoreApi:PasswordResetUrl` nếu có, không thì tới trang đặt lại mật khẩu của cửa hàng. Thanh toán qua API: xem `flow` của từng phương thức trong `GET /store/v1/payment-methods` và tài liệu ở `/docs`.

## Dữ liệu có sẵn và theme

Migrator cũng nạp dữ liệu địa chỉ (chỉ thêm dòng còn thiếu, giữ nguyên chỗ đã sửa trong trang quản trị): 245 quốc gia (ngoài Việt Nam và Mỹ, các nước tắt sẵn thanh toán/giao hàng: bật nước bạn bán trong **Quốc gia**), các bang của Mỹ, và 34 tỉnh/thành cùng 3.321 phường/xã của Việt Nam theo địa giới từ 1/7/2025 (không còn cấp quận/huyện; Id = mã hành chính, ví dụ TP. Hồ Chí Minh = 79). Nguồn và cách cập nhật khi có nghị quyết mới: `src/Core/Modules/VibeCommerce.Module.Core/Data/Locations/build_vn_units.py`.

Khi nạp dữ liệu mẫu: quầy POS, máy đã ghép và cài đặt POS được giữ lại. Bộ Nhà hàng chuyển mọi quầy sang kiểu nhà hàng (thêm quầy `QUAY01` nếu chưa có) và thay sơ đồ bàn, bếp, nhóm tuỳ chọn; hai bộ còn lại đưa quầy về kiểu bán lẻ. Ca và đơn bán tại quầy cũ bị xoá cùng đơn hàng.

Đổi theme ở **Hệ thống > Giao diện cửa hàng**. Danh sách theme do cửa hàng ghi vào database mỗi lần khởi động (các setting `Theme.Installed.*`), nên cần chạy FrontStoreWeb ít nhất một lần. Nút **Xem thử** mở cửa hàng với `?previewTheme=<Tên>` (lưu trong cookie 1 giờ, `?previewTheme=` để tắt).

Theme **Vibe** có giao diện giống bản Next.js (`src/HeadlessWebClients/FrontStoreWebNextjs`) và bản Nuxt (`src/HeadlessWebClients/FrontStoreWebNuxtjs`), dùng được với bộ dữ liệu mẫu nào cũng được.

Ngôn ngữ của cửa hàng quản lý ở **Quản trị > Hệ thống > Ngôn ngữ**: ngôn ngữ mặc định (cửa hàng mới: chỉ bật tiếng Anh, chọn thêm ở bước đầu của phần thiết lập) có địa chỉ không kèm mã, mỗi ngôn ngữ khác có địa chỉ riêng như `/vi/`. Thêm, tắt hay đổi ngôn ngữ mặc định có hiệu lực ngay ở mọi host, không cần khởi động lại.

## Nhập sản phẩm bằng nhiều ngôn ngữ

Khi cửa hàng bật từ hai ngôn ngữ, form tạo và sửa sản phẩm có một tab cho mỗi ngôn ngữ. Nhập tên và mô tả ở từng tab rồi lưu một lần:

- Tab đầu là ngôn ngữ mặc định và bắt buộc có tên. Giá, ảnh, tồn kho, đường dẫn và các trường SEO dùng chung cho mọi ngôn ngữ.
- Tab có chấm vàng là chưa dịch đủ. Phần để trống sẽ hiện nội dung của ngôn ngữ mặc định trên cửa hàng.
- Danh sách sản phẩm có cột **Bản dịch** và bộ lọc theo ngôn ngữ còn thiếu bản dịch.

Danh mục, trang nội dung, menu và các nội dung khác vẫn dịch ở trang dịch riêng.

## Nhập và xuất sản phẩm bằng CSV

Ở **Sản phẩm**, bấm **Xuất CSV** để tải các sản phẩm đang lọc, sửa trong Excel hoặc Google Sheets rồi bấm **Nhập CSV**. Trang quản trị cho xem trước từng thay đổi và từng dòng lỗi; chưa có gì được lưu cho tới khi bấm nhập. Còn một dòng lỗi thì không dòng nào được nhập.

- Dòng có `Id` (hoặc `Sku`) đã có sẽ cập nhật sản phẩm đó. SKU mới sẽ thêm sản phẩm ở trạng thái ẩn, cần có tên và giá.
- Chỉ các cột có trong file bị đổi, nên có thể nhập file chỉ gồm `Sku` và `Price`.
- Giá viết liền, không có dấu phân cách hàng nghìn: `125000` hoặc `12.50`.
- Danh mục viết `Rau củ >> Rau lá`, nhiều danh mục cách nhau bằng ` | `. Danh mục và thương hiệu phải có sẵn.
- Biến thể chỉ đổi được SKU, mã vạch, giá và giá gốc. Tồn kho không nhập bằng CSV: dùng phiếu kho hoặc kiểm kê.
- Trong Excel hãy lưu dạng **CSV UTF-8** và để cột mã vạch ở định dạng Text. Mỗi file tối đa 5.000 dòng.

## Hoàn tiền

Mở đơn hàng, bấm **Hoàn tiền**, chọn số tiền (một phần hoặc toàn bộ) và lý do. Mặc định chỉ quản trị viên làm được; muốn giao cho vai trò khác thì bật quyền **Hoàn tiền cho đơn hàng** ở **Nhân sự > Vai trò và quyền**.

- Stripe, PayPal, MoMo: hệ thống gọi cổng thanh toán để trả tiền.
- Tiền mặt, COD, VietQR, Ngân Lượng, Braintree, Cashfree: trả tiền cho khách trước, rồi ghi nhận lại trên đơn.
- **Chờ kết quả** nghĩa là cổng thanh toán chưa trả lời rõ ràng. Đừng hoàn lại lần nữa: bấm **Kiểm tra lại**, hoặc xem giao dịch trên trang của cổng rồi bấm **Xác nhận kết quả**.
- Đổi trạng thái đơn sang "Đã hoàn tiền" không tự trả tiền cho khách.

## Nhiều tiền tệ

Vào **Hệ thống > Tiền tệ** để cho khách xem giá bằng tiền tệ khác:

1. Nhập tỷ giá thật (tỷ giá có sẵn chỉ để tham khảo và không tự cập nhật), chọn mức làm tròn rồi bật tiền tệ.
2. Chọn tiền tệ mặc định cho từng ngôn ngữ, ví dụ tiếng Nhật thì thấy giá bằng JPY.

Cửa hàng hiện nút đổi tiền tệ khi có từ hai tiền tệ trở lên. Đơn hàng luôn thu bằng tiền tệ của cửa hàng: giỏ hàng và trang thanh toán ghi rõ điều này, còn đơn hàng lưu lại tiền tệ khách đã xem và tỷ giá lúc đặt.

App di động hoặc trang web riêng gửi mã tiền tệ trong header `X-Currency` khi gọi Store API; chỉ các trường `...Text` được quy đổi.

## Sửa trang quản trị hoặc CSS theme

```bash
cd src/BackOfficeWeb && npm install && npm run dev     # http://localhost:5173, proxy API sang https://localhost:7200
npm run build                                                      # ghi vào src/BackOfficeWeb/dist

cd src/FrontStoreWeb && npm install           # một lần: workspace npm chung (các theme + thư viện JS của cửa hàng)
npm run build                                  # build CSS + icon của mọi theme và chép thư viện (Alpine.js, noUiSlider, aspnet-client-validation) vào Core.FrontStoreWeb/wwwroot/vendor (hoặc trong VibeCommerce.Theme.GreenStore: npm run build / npm run watch)
```

Khi đã `npm install` trong `src/FrontStoreWeb`, `dotnet build` tự build lại CSS của theme nếu style hoặc view thay đổi (bỏ qua bằng `-p:SkipThemeAssets=true`). File CSS/JS đã build được commit, nên máy không có Node vẫn build và chạy được.

Thêm theme mới: xem [README của Themes](../src/FrontStoreWeb/Themes/README.md).

## Máy bán hàng (POS)

App desktop `src/FrontStorePos` (Tauri 2 + React) dùng ở quầy: quét mã vạch, giỏ hàng, thu tiền mặt hoặc chuyển khoản VietQR, in hoá đơn ra máy in nhiệt, mở két, màn hình cho khách. App chỉ nói chuyện với host **FrontStorePosApi**, không vào trang quản trị.

**Cài một lần trên máy dev:** Node 22, Rust (`rustup`, bản stable) và phần cần cho Tauri của hệ điều hành: macOS cần Xcode Command Line Tools; Windows cần "Desktop development with C++" (MSVC) và WebView2 (có sẵn trên Windows 10/11); Linux cần `libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf`. App gọi `https://localhost:7400` bằng code Rust, nên chứng chỉ dev phải được tin: `dotnet dev-certs https --trust`.

```bash
dotnet run --project src/FrontStorePosApi/VibeCommerce.FrontStorePosApi   # https://localhost:7400 (tài liệu API ở /docs, chỉ khi chạy dev)
cd src/FrontStorePos && npm install && npm run tauri dev                  # mở cửa sổ app (lần đầu build Rust mất vài phút)
```

1. **Trang quản trị:** cấp quyền "Đăng nhập máy bán hàng, mở / đóng ca của mình và bán hàng" (`pos.sell`, nhóm "Bán tại quầy") cho vai trò thu ngân (**Hệ thống > Nhân sự > Vai trò và quyền**; admin có sẵn). Tạo máy ở **Bán hàng > Bán tại quầy > Máy bán hàng**: mã, tên, **kho** (máy bán và trừ tồn ở kho này). Mở máy > tạo mã ghép: mã 8 ký tự, dùng một lần, hết hạn sau 10 phút, hiện kèm địa chỉ máy chủ (`PosApi:PublicUrl` của BackOfficeApi; khi dev là `https://localhost:7400`).
2. **App:** nhập địa chỉ máy chủ, mã ghép và tên máy. Khoá của thiết bị nằm trong Keychain / Credential Manager / Secret Service, không bao giờ hiện ra. Thu hồi thiết bị ở trang quản trị thì app quay về màn hình ghép ngay ở lệnh kế tiếp.
3. **Đăng nhập** bằng tài khoản nhân sự có `pos.sell` (có 2FA thì nhập mã), **mở ca** với số tiền đầu ca, rồi bán: quét mã vạch hoặc gõ tên/mã, F4 chọn khách (Khách lẻ nếu không chọn), F8 tiền mặt, F9 VietQR (cần cài tài khoản nhận tiền ở **Bán tại quầy > Cài đặt**), F10 in lại, Ctrl+Delete huỷ giỏ. Menu "⋮": Thu / chi tiền mặt, Mở két, Đóng ca (đếm tiền, ghi chú khi lệch, in báo cáo ca).
4. **Mất mạng:** banner đỏ hiện sau tối đa 10 giây, vẫn quét được hàng có trong danh mục trên máy, thanh toán bị khoá. Lệnh bán đang gửi mà mất mạng thì chuyển sang "Đang xác nhận" và tự gửi lại cùng mã khi có mạng, nên không tạo đơn trùng. Giỏ hàng lưu trên máy, tắt app mở lại vẫn còn.

**Máy in hoá đơn và két** (menu "⋮" > Cài đặt máy, lưu riêng cho từng máy tính): máy in nhiệt ESC/POS khổ 80 mm hoặc 58 mm.
- Máy in mạng: nhập IP (cổng 9100 mặc định, ví dụ `192.168.1.50` hoặc `192.168.1.50:9100`).
- Máy in USB: cài máy in trong hệ điều hành rồi chọn trong danh sách. macOS/Linux thêm máy in trong CUPS (System Settings > Printers, hoặc `lpadmin -p XP80 -E -v usb://… -m raw`); app gửi lệnh thô (`lp -o raw`). Windows dùng driver của hãng; app gửi kiểu RAW qua spooler.
- Két nối vào cổng két của máy in; đổi "Chân mở két" sang 5 nếu két không mở. "In thử" in chữ tiếng Việt có dấu, viền giấy và một mã QR.
- Logo và mã QR cuối hoá đơn đặt ở **Bán tại quầy > Cài đặt** (logo chọn trong Thư viện ảnh; đường dẫn QR có thể chứa `{orderId}`), cùng dòng đầu, dòng cuối và mã số thuế.
- In lỗi (máy in tắt, hết giấy) không làm hỏng đơn: app báo lỗi, đơn vẫn còn, in lại ở "Đơn trong ca" hoặc F10.

**Màn hình cho khách:** máy có từ hai màn hình thì chọn màn hình phụ trong Cài đặt máy; app mở một cửa sổ toàn màn hình ở đó, hiện giỏ hàng và tổng tiền, mã VietQR khi chuyển khoản, lời cảm ơn và tiền thối khi xong. Máy một màn hình thì mã VietQR hiện ở màn hình chính.

Kiểm tra: `npm run typecheck && npm run lint && npm test && npm run check:i18n` trong `src/FrontStorePos`; `cargo test` trong `src/FrontStorePos/src-tauri` và `src/FrontStorePos/src-tauri/plugins/printer`. Thử in không cần máy in thật: chạy một chương trình nhận TCP ở `127.0.0.1:9100` (trình giả lập ESC/POS) và đặt máy in mạng `127.0.0.1`.

## Phát hành app máy bán hàng

Workflow `.github/workflows/pos-release.yml` build bản cài Windows (`.msi`, `.exe`), macOS Apple silicon và Intel (`.dmg`) và Linux (`.deb`, `.AppImage`, `.rpm`) khi đẩy tag `pos-vX.Y.Z` (bản nháp trên GitHub Releases), hoặc chạy tay (bản cài nằm trong artifact của lần chạy).

- **Cập nhật tự động** cần một cặp khoá ký: `cd src/FrontStorePos && npm run tauri signer generate -- -w ~/.tauri/vibe-pos.key`. Lưu khoá riêng vào secret `TAURI_SIGNING_PRIVATE_KEY` (mật khẩu vào `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`), khoá công khai vào biến `POS_UPDATER_PUBKEY`, và `POS_UPDATER_ENDPOINT=https://pos.example.vn/releases/latest.json`. Mất khoá riêng thì các máy đã cài không nhận được bản mới nữa (phải cài lại bằng tay): cất một bản sao an toàn.
- Mỗi tag có artifact `pos-releases-pos-vX.Y.Z` (`releases/latest.json` + `releases/X.Y.Z/*`); giải nén vào `/opt/vibecommerce/` trên máy chủ. App kiểm tra bản mới khi mở và sau khi đóng ca (không hỏi khi đang có giỏ hàng hay lệnh bán chờ), tải về, kiểm chữ ký rồi khởi động lại. Gói bị sửa (chữ ký không khớp) bị từ chối.
- Ký mã: macOS cần chứng chỉ Developer ID và notarize (secret `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID`); thiếu thì bản cài vẫn chạy nhưng macOS hỏi xác nhận khi mở lần đầu (chuột phải > Open). Windows chưa ký thì SmartScreen cảnh báo ("More info" > "Run anyway").

## Cổng người bán và người giao hàng

Người bán (vendor) và người giao hàng (shipper: nhân viên giao hàng của shop hoặc tài xế thuê ngoài, hãng "Tự giao / nhập tay") **không vào trang quản trị**. Họ đăng nhập ở cổng riêng trên cửa hàng, chỉ thấy dữ liệu của chính mình:

| Cổng | Cửa hàng (theme) | API headless |
|---|---|---|
| Người bán (chỉ xem: đơn, sản phẩm, tồn kho, vận đơn) | `https://localhost:7100/vendor` | `/store/v1/vendor/...` (đăng nhập `/store/v1/vendor/auth/login`) |
| Người giao hàng (đơn cần lấy / đang giao / đã xong, cập nhật bước giao, thu COD, chia sẻ vị trí) | `https://localhost:7100/shipper` | `/store/v1/shipper/...` (đăng nhập `/store/v1/shipper/auth/login`) |

- Tạo tài khoản trong trang quản trị: **Bán hàng > Vận đơn > Người giao hàng** và **Bán hàng > Người bán** (mở người bán > "Tài khoản cổng người bán"). Đặt mật khẩu ngay hoặc gửi email mời; link mời / đặt lại mật khẩu trỏ tới `FrontStore:BaseUrl` + `/vendor/reset-password` hoặc `/shipper/reset-password`, nên cần cấu hình `FrontStore:BaseUrl` và gửi email.
- Giao vận đơn cho người giao hàng: mở vận đơn hãng "Tự giao / nhập tay" > mục "Người giao hàng" (hoặc chọn ngay khi tạo vận đơn). Người giao hàng báo "Đã lấy hàng", "Đang giao", "Đã giao" (đơn COD phải xác nhận đã thu tiền), "Giao không thành công", "Đang hoàn" (hai bước sau cần lý do); "Đã hoàn" và "Huỷ" vẫn do nhân viên. Khi họ nộp tiền COD, nhân viên bấm "Ghi nhận đã nộp" ở dòng "Thu hộ (COD)" của vận đơn; danh sách Người giao hàng cho biết ai đang giữ tiền COD.
- Chia sẻ vị trí trên điện thoại cần HTTPS (trình duyệt chỉ cho phép định vị trên trang bảo mật).
- Người bán gán cho sản phẩm và kho ở trường "Người bán" (kho đã có hàng tồn thì không đổi người bán được).
- Một email chỉ dùng cho một loại tài khoản: khách hàng, nhân sự, người bán hoặc người giao hàng. Tài khoản người bán / người giao hàng đăng nhập cửa hàng thì được đưa về cổng của mình, không mua hàng được.

## Giao hàng GHN, GrabExpress và bản đồ

Cấu hình ở **Quản trị > Hệ thống > Vận chuyển** (cần quyền Hệ thống "Giao diện, thanh toán, vận chuyển, thuế và quốc gia"):

- **Giao Hàng Nhanh (GHN):** lấy Token API và Shop ID trong trang quản lý GHN (thử nghiệm: tài khoản ở `5sao.ghn.dev`, bật "Môi trường thử" để gọi `dev-online-gateway.ghn.vn`). Bấm "Kiểm tra kết nối" rồi chọn cửa hàng, bật GHN và lưu. Kho gửi cần có **phường / xã** và **số điện thoại** (Kho > Danh sách kho).
- **GrabExpress (giao nhanh nội thành):** cần hợp đồng GrabExpress for Business để có Client ID / Client secret trên GrabPlatform. Grab giao theo toạ độ: ghim vị trí kho trên bản đồ (Kho > Danh sách kho > "Vị trí trên bản đồ"); điểm giao được tìm theo địa chỉ khách, nhân viên kiểm tra và kéo ghim khi tạo vận đơn.
- **Webhook (trạng thái tự cập nhật):** dán địa chỉ hiện trong hộp cấu hình vào trang của hãng: GHN `https://shop.example.vn/shipping/webhooks/ghn?token=…`, Grab `https://shop.example.vn/shipping/webhooks/grabexpress` với "secret" (Grab gửi trong header `Authorization`). Địa chỉ phải là HTTPS công khai, nên máy dev không nhận được webhook (có thể dùng tunnel). Không có webhook vẫn chạy được: BackOfficeApi tự hỏi hãng mỗi `Shipments.SyncMinutes` phút, đơn Grab đang giao mỗi `LiveSyncSeconds` giây, và nút "Cập nhật từ hãng" hỏi ngay.
- **Bản đồ:** mặc định dùng Leaflet + tile của OpenStreetMap và Nominatim để tìm địa chỉ (tối đa 1 yêu cầu/giây). Lượng truy cập của một cửa hàng là phù hợp với chính sách của OpenStreetMap; khi lưu lượng lớn hãy đổi sang nhà cung cấp tile hoặc máy chủ tile riêng (hộp "Cài đặt giao hàng": `Maps.TileUrl`, `Maps.Attribution`, `Maps.GeocoderUrl`; để trống địa chỉ geocoder thì nhân viên ghim tay).
- Huỷ vận đơn (hoặc hãng báo huỷ / đã hoàn hàng) thì hàng tự nhập lại kho đã xuất và đơn hàng quay về trạng thái trước khi giao; giao đủ mọi kiện thì đơn chuyển sang trạng thái đặt ở `Shipments.DeliveredOrderStatus`.
