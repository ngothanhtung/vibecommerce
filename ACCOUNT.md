# Tài khoản (môi trường dev)

Lấy từ database dev `vibe_fpp` ngày 30/12/2026. Chỉ dùng cho máy dev, không dùng các mật khẩu này trên server thật.

Mật khẩu ghi "chưa rõ" là vì database chỉ lưu bản băm: điền vào nếu bạn còn nhớ, hoặc đặt lại (xem cuối file).

## Nơi đăng nhập

| Loại tài khoản | Trang web | API |
|---|---|---|
| Nhân sự | http://localhost:5173/login | https://localhost:7200 (`POST /api/account/login`) |
| Thu ngân (nhân sự có quyền `pos.sell`) | App FrontStorePos | https://localhost:7400 (`POST /pos/v1/auth/login`, cần thiết bị đã ghép) |
| Khách hàng | https://localhost:7100 hoặc http://localhost:3000 (Next.js) | https://localhost:7300 (`POST /store/v1/auth/login`) |
| Người bán | https://localhost:7100/vendor | https://localhost:7300 (`POST /store/v1/vendor/auth/login`) |
| Người giao hàng | https://localhost:7100/shipper | https://localhost:7300 (`POST /store/v1/shipper/auth/login`) |

Mỗi email chỉ thuộc một loại tài khoản và chỉ đăng nhập được ở đúng nơi của loại đó.

## Nhân sự

| Email | Mật khẩu | Tên | Vai trò | Quyền | 2FA |
|---|---|---|---|---|---|
| `admin@vibecommerce.com` | `1qazZAQ!` | Root Admin | admin | Tất cả | Tắt |
| `pos-cashier-test@vibecommerce.com` | chưa rõ | Thu ngân thử | Thu ngân (thử) | `pos.sell` | Tắt |
| `pos-viewer-test@vibecommerce.com` | chưa rõ | Xem POS thử | POS chỉ xem (thử) | `pos.view`, `pos.sell` | Tắt |
| `pos-2fa-test@vibecommerce.com` | chưa rõ | Thu ngân 2FA (thử) | POS chỉ xem (thử) | `pos.view`, `pos.sell` | Bật |

Migration tạo sẵn tài khoản admin; các tài khoản `pos-*` chỉ có trong database này.

## Khách hàng

| Email | Mật khẩu | Tên |
|---|---|---|
| `khach@example.com` | chưa rõ | Nguyễn Văn Khách |
| `tungnt@softech.vn` | chưa rõ | Tony Woo |
| `ngothanhtung.it@gmail.com` | chưa rõ | Tony Woo (Customer) |

Tài khoản khách do các lần chạy thử tạo ra (mật khẩu chưa rõ):

| Email | Tên |
|---|---|
| `apitest+1796292969@example.com` | Khách Đã Sửa |
| `storetest+1796293083@example.com` | Khách Storefront |
| `paytest+1796293770@example.com` | Khách Thanh Toán |
| `cmptest+1796294610@example.com` | So Sánh |
| `splittest+1796294619@example.com` | Khách Tách Lớp |
| `modern+1796298413@example.com` | Khách Hiện Đại |
| `next-test-1796316520221@example.com` | Next Test |
| `next-cookie-1796316541300@example.com` | Cookie Tester |
| `pw-1796316694630@example.com` | Playwright Tester |
| `rr-1796455343@example.com` | Khách Trả Hàng |
| `e2e-online-59631786@example.com` | Khách online E2E |

## Người bán

Chưa có tài khoản nào. Tạo ở trang quản trị: **Bán hàng > Người bán**, mở một người bán > "Tài khoản cổng người bán".

| Email | Mật khẩu | Tên | Người bán |
|---|---|---|---|
| | | | |

## Người giao hàng

Chưa có tài khoản nào. Tạo ở trang quản trị: **Bán hàng > Vận đơn > Người giao hàng**.

| Email | Mật khẩu | Tên |
|---|---|---|
| | | |

## Tài khoản hệ thống (không đăng nhập)

- "Khách lẻ": khách mặc định của đơn bán tại quầy, đang khóa, không có email và mật khẩu.
- `…@guest.vibecommerce.com`: khách vãng lai, tự tạo khi có người mua mà chưa đăng nhập.

## Đặt lại mật khẩu

- Nhân sự: đăng nhập admin > **Hệ thống > Nhân sự**.
- Khách hàng: đăng nhập admin > **Khách hàng**.
- Mật khẩu của nhân sự, người bán và người giao hàng cần ít nhất 8 ký tự, có chữ và số.
