# VibeCommerce · SPEC triển khai Email Queue và Email Center

Phiên bản 1.1 (chờ duyệt) · 03/01/2027 · Claude Code · ASP.NET Core 11, PostgreSQL, EF Core/Npgsql

Bản 1.1 đã đối soát với source ở commit `642ffa0` cùng các thay đổi chưa commit. Nội dung từ mục 01 trở đi viết theo phương án đề xuất ở mục 00. Nếu anh/chị chọn khác, mục liên quan sẽ được sửa trước khi viết code.

## 00. Đối soát với hệ thống hiện tại

### Cần duyệt

| # | Câu hỏi | Đề xuất trong bản này |
|---|---|---|
| D1 | Thư xác nhận đơn hàng hiện **không được gửi**: dòng đăng ký `AfterOrderCreatedSendEmailHanlder` trong `Module.Orders/ModuleInitializer.cs` bị comment từ commit đầu tiên. Có bật lại không? | Có. Gửi qua queue, mặc định bật, có công tắc tắt |
| D2 | Chưa có thư thanh toán thành công, hủy đơn, giao hàng, hoàn tiền. Sự kiện nghiệp vụ thì đã có. Có làm trong P0 không? | Có, nhưng mặc định tắt để cửa hàng tự bật |
| D3 | Mỗi host có bộ khóa Data Protection riêng, nên mã đặt lại mật khẩu tạo ở host này không dùng được ở host khác. Có thêm bộ khóa dùng chung cho mã Identity không? | Có, bắt buộc để Worker tạo được link. Đồng thời sửa lỗi có sẵn ở mục "Lỗi có sẵn" |
| D4 | SendGrid chỉ có adapter, không host nào nạp trong `modules.json` và không có màn hình cấu hình. Có làm trong P0 không? | Không. P0 chỉ SMTP, SendGrid chuyển sang P1 |
| D5 | SPEC gốc chưa nhắc các thư đang chạy: thẻ quà tặng, đổi trả, affiliate, có hàng trở lại, cảnh báo tồn kho. Có chuyển sang queue không? | Có, ở bước cuối của P0. Hai loại trong số này có lúc gửi SMTP khi transaction còn mở |
| D6 | Trang chia sẻ wishlist cho người **chưa đăng nhập** gửi nội dung tự nhập tới địa chỉ bất kỳ, không giới hạn số lần. Xử lý thế nào? | Bắt buộc đăng nhập, tối đa 5 thư/ngày/tài khoản, gửi qua queue |

### Khác biệt với SPEC 1.0

| SPEC 1.0 | Thực tế trong source | Điều chỉnh |
|---|---|---|
| Kiểm tra outbox có sẵn | Đã có outbox `WebhookDelivery` với `IWebhookPublisher`, `IWebhookSender`, `WebhookDeliveryBackgroundService`: ghi trong transaction của nghiệp vụ, nhận việc bằng UPDATE có điều kiện, retry theo lịch | Theo cùng khuôn mẫu, bảng riêng vì email cần attempts, lease và trạng thái unknown |
| Nhiều store, `store_id` | Hệ thống một cửa hàng, không có `store_id` ở bất kỳ bảng nào. Vendor là người bán, không phải store | Bỏ `store_id` và các kiểm tra chéo store |
| Schema `mail` | Mọi bảng ở schema mặc định, tên `t_vibecommerce_{module}_{entity}`, cột PascalCase, khóa `bigint`, enum lưu số | Đổi tên bảng và SQL ở mục 04, 05 |
| Identity có thể ở kho khác | Identity dùng chung `VibeDbContext` | Ghi job cùng transaction, bỏ phần đối soát hai kho |
| `secret_ref` hoặc payload mã hóa | Mã Identity có thể tạo lại từ tài khoản | Không lưu mã. Worker tạo mã lúc gửi (mục 03) |
| LOGIN_OTP | Có code ở `AccountController.SendCode`, nhưng không có chỗ nào để khách bật xác thực hai bước. Nhân viên dùng ứng dụng TOTP | Chuyển sang backlog, không đưa vào P0 |
| Cấu hình trong `appsettings` | Cài đặt nằm trong DB, bốn host tự nạp lại khi đổi | Công tắc đặt trong DB để mọi host đồng nhất, tham số kỹ thuật ở `appsettings` |
| `/api/admin/mail/jobs`, cursor, 409 | API admin dùng `api/{tên}`, danh sách `POST .../grid` phân trang theo trang, chưa có mã 409 | Theo quy ước repo, thêm `ResultErrors.Conflict` → 409 |
| Năm quyền `mail.*` | Quyền đặt theo cặp `.view` và `.manage` | `mail.view`, `mail.manage` |
| Metric theo lane/provider | Repo chưa có hạ tầng metric hoặc health check | P0 hiện số liệu trong Email Center và báo chuông. Xuất metric ở P1 |

### Lỗi có sẵn, xử lý trong phạm vi SPEC

- **Link mời và đặt lại mật khẩu cho người bán, shipper có khả năng cao không dùng được.** BackOfficeApi tạo mã, FrontStoreWeb kiểm tra mã, hai host có tên ứng dụng và bộ khóa khác nhau. Đã thử riêng Data Protection với hai cấu hình này: giải mã báo lỗi. Chưa chạy thử trọn luồng trên trình duyệt. Quên mật khẩu qua Store API khi không đặt `FrontStoreApi:PasswordResetUrl` gặp cùng vấn đề.
- **Link đặt lại mật khẩu ở FrontStoreWeb lấy tên miền từ request.** Header Host giả có thể đổi đích của link. Chuyển sang `FrontStore:BaseUrl`.
- **Gửi SMTP trong lúc giữ transaction.** Thư thẻ quà tặng khi xác nhận chuyển khoản POS, và thư có hàng trở lại khi thay đổi tồn kho nằm trong một transaction lớn hơn, ví dụ tự hủy đơn quá hạn thanh toán. SMTP chậm sẽ giữ khóa đơn và tồn kho; rollback sau đó không thu hồi được thư.
- **Adapter SendGrid không kiểm tra mã phản hồi**, nên thư bị từ chối vẫn được coi là đã gửi.

## 01. Lệnh thực hiện

> Đọc toàn bộ SPEC và CLAUDE.md. Lập kế hoạch ngắn rồi triển khai P0 từ migration, tích hợp nghiệp vụ, Worker đến BackOffice và kiểm thử. Cập nhật tài liệu theo mã thực tế, báo cáo theo mục 11. Chỉ triển khai P1 và P2 khi được yêu cầu.

**Kịch bản nghiệm thu.** Khi Worker đang tắt, khách đặt hàng thành công. PostgreSQL có một đơn và đúng một yêu cầu gửi xác nhận. Khởi động hai Worker, chỉ một Worker nhận việc. SMTP trả lỗi tạm thời, sau đó chấp nhận email. BackOffice hiển thị hai lần thử, một phản hồi tiếp nhận và không cho retry bản đã được tiếp nhận. Nếu đơn rollback thì không có email nào được gửi.

### Điều kiện trước khi bắt đầu

- Các thay đổi chưa commit đang chạm đúng những file của SPEC này: TLS của SMTP, `OrderEmailService`, `RecordPayment`, hủy đơn tự động, thông báo chuông. Commit chúng trước, rồi làm việc trên nhánh riêng.
- Giữ .NET 11 (`global.json` 11.0.100), EF Core 11, MailKit. Không thêm microservice, RabbitMQ hoặc Redis.
- Không gửi thư thật, chạy migration production hay thay đổi secret thật trong quá trình phát triển.

### Các nơi gửi thư hiện tại

Mọi nơi đều gọi `IEmailSender.SendEmailAsync` trực tiếp. Không có thư do framework Identity tự gửi.

| Nơi gọi | Thư | Chạy ở host | Lúc gửi |
|---|---|---|---|
| `Module.Orders/OrderEmailService` | Xác nhận đơn | Mọi host tạo đơn | Sau commit, đang tắt (D1) |
| `Module.Orders/GiftCardEmailService` | Mã thẻ quà tặng | Mọi host | Trong `OrderChanged`, có thể trong transaction |
| `Module.Orders/ReturnRequestService` | Đổi trả: khách và cửa hàng | FrontStoreWeb, FrontStoreApi, BackOfficeApi | Trong request |
| `Module.Orders/AffiliateEmailService` | Duyệt, từ chối, chi trả, lên hạng | BackOfficeApi, tác vụ nền | Trong request |
| `Module.Inventory/StockSubscriptionService` | Có hàng trở lại | Host làm thay đổi tồn kho | Sau commit của kho, nhưng có thể còn trong transaction bao ngoài |
| `Module.Inventory/InventoryMonitorBackgroundService` | Cảnh báo tồn kho hằng ngày | BackOfficeApi | Tác vụ nền |
| `Core.FrontStore/CustomerAccountService` | Đặt lại mật khẩu của khách | FrontStoreWeb, FrontStoreApi | Trong request |
| `Core.FrontStore/PortalAccountService` | Đặt lại mật khẩu portal (tự yêu cầu) | FrontStoreWeb, FrontStoreApi | Trong request |
| `Core.BackOffice/PortalAccountEmailService` | Mời và đặt lại mật khẩu portal (nhân viên gửi) | BackOfficeApi | Sau khi lưu tài khoản |
| `Core.BackOffice/StaffAccountEmailService` | Mời và đặt lại mật khẩu nhân viên | BackOfficeApi | Sau khi lưu tài khoản |
| `WishListController.Share` | Chia sẻ wishlist | FrontStoreWeb | Trong request (D6) |
| `AccountController.SendCode` | Mã xác thực | FrontStoreWeb | Không có đường kích hoạt |
| `EmailSettingsAdminService` | Thư thử cấu hình | BackOfficeApi | **Giữ gửi trực tiếp** để nhân viên thấy kết quả ngay |

## 02. Phạm vi và luồng nghiệp vụ

| Mốc | Kết quả |
|---|---|
| P0 | Bảng job làm hàng đợi bền vững kiêm outbox, Worker, SMTP, template, Email Center, audit, migration và test |
| P1 | SendGrid, webhook delivery/bounce/complaint có xác minh và chống replay, suppression list, LISTEN/NOTIFY để đánh thức Worker, xuất metric, archive |
| P2 | Chiến dịch marketing có quản lý đồng ý, giới hạn riêng, broker hoặc mở rộng kênh khi có nhu cầu |

Không tự bổ sung nghiệp vụ thanh toán, hoàn tiền hay OTP.

| Template | Nơi enqueue, luôn trong transaction | Khóa sự kiện | Lane | Mặc định |
|---|---|---|---|---|
| ORDER_PLACED | Handler của `OrderCreated`, trong transaction của `OrderService.CreateOrder` hoặc của giao dịch POS bao ngoài | `order:{orderId}:placed` | transactional | Bật (D1) |
| PAYMENT_SUCCEEDED | `PaymentGatewayBase.RecordPayment`, trước `Commit` | `payment:{paymentId}:succeeded` | transactional | Tắt (D2) |
| ORDER_CANCELED | Handler của `OrderChanged` khi trạng thái mới là `Canceled` | `order-history:{historyId}:canceled` | transactional | Tắt (D2) |
| SHIPMENT_DISPATCHED | `ShipmentTrackingService.Apply`, lần đầu `PickedUpOn` có giá trị | `shipment:{shipmentId}:dispatched` | transactional | Tắt (D2) |
| REFUND_SUCCEEDED | `RefundAdminService.Apply`, khi dòng hoàn tiền chuyển sang `Succeeded` | `refund:{refundId}:succeeded` | transactional | Tắt (D2) |
| ACCOUNT_INVITATION | Tạo tài khoản hoặc gửi lại lời mời cho nhân viên, người bán, shipper | `user:{userId}:invite:{issueId}` | critical | Luôn bật |
| PASSWORD_RESET | Yêu cầu đặt lại của khách, nhân viên, người bán, shipper | `user:{userId}:reset:{issueId}` | critical | Luôn bật |
| GIFT_CARD, RETURN_REQUEST, AFFILIATE_*, BACK_IN_STOCK, STOCK_ALERT, WISHLIST_SHARE | Thay lời gọi hiện có, giữ điều kiện gửi như cũ (D5, D6) | ID bản ghi kèm lần đổi trạng thái | transactional | Như hiện tại |

- Khóa đầy đủ thêm vai trò người nhận ở cuối, ví dụ `order:10001:placed:customer`.
- `issueId` là GUID sinh một lần khi nhận yêu cầu, không sinh lại khi retry. Nếu tài khoản đang có job cùng loại chưa gửi thì dùng lại job đó, tránh việc bấm nhiều lần tạo nhiều thư.
- Chỉ đơn cấp cao nhất (`ParentId` null) tạo thư. Đơn con theo người bán thì không.
- Thư ORDER_PLACED của đơn `PendingPayment` ghi rõ đang chờ thanh toán. Đặt hàng COD không đồng nghĩa đã thanh toán.
- Tiền về cho đơn đã hủy không gửi PAYMENT_SUCCEEDED. Trường hợp đó đã có chuông `late-payment` cho nhân viên. Giao dịch tại quầy POS cũng không gửi thư này.
- Mỗi job chỉ có một người nhận, lấy từ dữ liệu nghiệp vụ. Bỏ qua địa chỉ trống, `@pos.invalid` và `@guest.vibecommerce.com`.
- Không mở API gửi tùy ý cho FrontStore.

## 03. Hợp đồng và transaction

- Đặt trong `Module.Core`, cạnh `IEmailSender` và outbox webhook: `IEmailQueue.Enqueue`, `IEmailTemplate`, `IEmailTransport`, `EmailDispatcher`, `EmailDispatchBackgroundService`. Module `EmailSenderSmtp` đổi sang cài đặt `IEmailTransport`. `IEmailSender` chỉ còn phục vụ thư thử cấu hình.
- Mỗi template là một `IEmailTemplate` do module sở hữu đăng ký, gồm mã, phiên bản, kiểu dữ liệu, tiêu đề và component Razor. Worker chạy trong BackOfficeApi, host này không nạp module FrontStore, nên **mọi template phải nằm ở module Core**.
- `Enqueue` dùng cùng `VibeDbContext` và **ném lỗi khi không có transaction đang mở**. Dùng `INSERT … ON CONFLICT ("IdempotencyKey") DO NOTHING` trên cùng connection, rồi đọc lại job khi trùng. Không commit riêng.
- Khi trùng khóa, trả job gốc nếu cùng người nhận và cùng dữ liệu, ngược lại báo lỗi `email-idempotency-conflict`. Không nuốt lỗi unique khác.
- Lỗi lưu job làm rollback nghiệp vụ. SMTP offline không ảnh hưởng checkout.

Các chỗ phải sửa vì hiện lưu xong mới phát sự kiện:

| Chỗ | Hiện tại | Sửa |
|---|---|---|
| `OrderAdminService.ChangeStatus` | `SaveChangesAsync` rồi `Publish`, không có transaction | Bao cả hai trong `BeginTransaction`. Handler lỗi sẽ rollback việc đổi trạng thái |
| `ShipmentTrackingService.ChangeOrderStatus` | Như trên | Như trên |
| `PaymentGatewayBase.RecordPayment` | Commit rồi mới phát `OrderChanged` | Enqueue trước `Commit`, không dựa vào `OrderChanged` |
| `RefundAdminService.Apply` | `ExecuteUpdateAsync` không có transaction | Bao update và enqueue trong một transaction. Nếu lỗi, dòng hoàn tiền vẫn `Pending`, số tiền vẫn được giữ |
| Tạo nhân viên, tài khoản portal | `UserManager.CreateAsync` rồi gửi thư | Bao trong một transaction, cùng `VibeDbContext` |
| `StockBatch.Commit` (có hàng trở lại) | Commit rồi mới phát `ProductBackInStock` | Handler mở transaction riêng, xóa đăng ký và enqueue cùng lúc. Nếu lỗi, khách vẫn còn đăng ký cho lần sau |
| Thư đổi trả, affiliate, cảnh báo tồn kho, wishlist, quên mật khẩu | Chưa chắc có transaction | Mở transaction quanh thay đổi nghiệp vụ và enqueue |

### Mã đặt lại mật khẩu và lời mời

- Payload chỉ giữ `userId`, mục đích và địa chỉ trang đích, không có mã. Worker gọi `GeneratePasswordResetTokenAsync` ngay trước khi gửi, nên mã không bao giờ nằm trong DB, log hoặc giao diện.
- Địa chỉ trang đích lấy từ cấu hình (`FrontStore:BaseUrl`, `BackOffice:BaseUrl`, `FrontStoreApi:PasswordResetUrl`), không lấy từ request. Giữ nguyên cách mã hóa `code` mà từng trang đang đọc.
- Trước khi gửi, Worker kiểm tra tài khoản còn hoạt động và đúng loại. Với lời mời, tài khoản phải chưa có mật khẩu. Không đạt thì chuyển `Expired`.
- Job đặt lại mật khẩu hết hạn sau 1 giờ, lời mời sau 24 giờ. Thời hạn của mã vẫn theo Identity, một ngày kể từ lúc gửi.
- Màn hình quên mật khẩu luôn trả lời như nhau, kể cả khi tài khoản không tồn tại.

**Bộ khóa dùng chung (D3).** Thêm `DataProtection:SharedKeysPath` (VPS: `/var/lib/vibecommerce/keys/shared`, dev: `.data/keys/shared`) và một token provider của Identity dùng bộ khóa này ở cả bốn host. Cookie và bearer token giữ bộ khóa riêng của từng host. Các link đã gửi trước khi triển khai sẽ hết hiệu lực và phải gửi lại. Production thiếu cấu hình này thì host báo lỗi khi khởi động.

### Ngôn ngữ

Chụp locale khi enqueue theo thứ tự: ngôn ngữ của request nếu chính người nhận đang thao tác trên storefront, `User.Culture`, ngôn ngữ mặc định của cửa hàng. Hiện thư do nhân viên kích hoạt được dựng theo ngôn ngữ của nhân viên, điểm này sẽ được sửa. Worker đặt `CurrentUICulture` theo job trước khi dựng thư.

Mẫu yêu cầu nội bộ:

~~~json
{
  "idempotencyKey": "order:10001:placed:customer",
  "type": "ORDER_PLACED",
  "templateVersion": 1,
  "recipientUserId": 42,
  "recipientEmail": "buyer@example.test",
  "locale": "vi-VN",
  "lane": "transactional",
  "businessType": "order",
  "businessId": 10001,
  "data": { "orderId": 10001, "total": 1500000, "currencyCulture": "vi-VN" }
}
~~~

## 04. PostgreSQL và migration

Entity nằm trong `Module.Core/Models`, cấu hình trong `CoreCustomModelBuilder`, migration tạo bằng `dotnet ef migrations add EmailQueue`. Dùng UTC `timestamptz`, khóa `bigint`, CHECK cho counter không âm và cho bộ cột lease cùng null hoặc cùng có giá trị.

| Bảng | Cột |
|---|---|
| `t_vibecommerce_core_email_jobs` | Id, IdempotencyKey, ParentId, Type, TemplateVersion, BusinessType, BusinessId, Lane, Priority, RecipientUserId, RecipientEmail, Locale, Payload |
| (tiếp) | Status, AttemptCount, MaxAttempts, AvailableOn, ExpiresOn, LeaseToken, LeaseUntil, WorkerId, Provider, ProviderMessageId, LastErrorCode, CorrelationId, CreatedOn, LatestUpdatedOn, AcceptedOn |
| `t_vibecommerce_core_email_attempts` | Id, JobId FK, AttemptNo, WorkerId, Provider, StartedOn, FinishedOn, Outcome, ProviderMessageId, ErrorCode, SafeDetail, DurationMs |
| `t_vibecommerce_core_email_job_actions` | Id, JobId FK, NewJobId, Action, ActorId, ActorEmail, Reason, Evidence, RequestId, RequestHash, CreatedOn. Unique (ActorId, RequestId) |

- Unique `IdempotencyKey` và (JobId, AttemptNo).
- Partial index (Lane, Priority DESC, AvailableOn, Id) cho Pending và Retrying, (LeaseUntil) cho Claimed và Sending. Index (CreatedOn DESC, Id DESC) và (BusinessType, BusinessId).
- Không đặt FK tới đơn hàng hoặc người dùng, để nạp lại dữ liệu mẫu và xóa bản ghi không bị chặn.
- Payload chỉ chứa dữ liệu cần để dựng thư, chụp tại thời điểm nghiệp vụ. Mã thẻ quà tặng không đưa vào payload: chỉ giữ ID thẻ, Worker đọc mã lúc gửi.
- Địa chỉ email lưu dạng thường, giống bảng người dùng hiện nay, vì dự án chưa có mã hóa cột. Giao diện và log luôn che.
- Cài đặt `Emails.PayloadRetentionDays` (30) xóa payload và địa chỉ của job đã kết thúc, `Emails.RetentionDays` (180) xóa cả dòng. Thêm vào `AuditLogCleanupBackgroundService`, nơi đang dọn webhook và chuông.
- Migration không tạo job cho đơn cũ.

## 05. Trạng thái và nhận việc

| Trạng thái (giá trị) | Ý nghĩa và chuyển tiếp |
|---|---|
| Pending (10), Retrying (20) | Đến `AvailableOn` thì nhận. Quá `ExpiresOn` chuyển Expired |
| Claimed (30) | Đã có lease, chưa gọi provider. Hết lease được trả về Retrying nếu còn hạn |
| Sending (40) | Đã mở attempt, có thể đã gọi provider. Hết lease chuyển Unknown để đối soát |
| Accepted (50) | Provider tiếp nhận. Dừng gửi. Chưa kết luận thư đã đến hộp thư |
| Failed (60) | Bị từ chối vĩnh viễn hoặc hết lượt thử sau các lần thất bại rõ ràng |
| Unknown (70) | Không biết provider đã nhận hay chưa. Không tự động gửi lại |
| Expired (80), Canceled (90) | Dừng xử lý |

Worker là `BackgroundService` đăng ký khi `GlobalConfiguration.RunsBackgroundJobs`, tức chỉ trong BackOfficeApi, giống các tác vụ nền khác. Hệ quả: khi dừng BackOfficeApi, thư đặt lại mật khẩu của khách cũng chờ tới khi host chạy lại. Mỗi tác vụ song song có DI scope và DbContext riêng. Số job nhận không vượt số slot trống.

SQL tham chiếu cho một lane:

~~~sql
WITH picked AS (
    SELECT "Id"
    FROM t_vibecommerce_core_email_jobs
    WHERE "Lane" = @lane
      AND "Status" IN (10, 20)
      AND "AvailableOn" <= now()
      AND ("ExpiresOn" IS NULL OR "ExpiresOn" > now())
      AND "AttemptCount" < "MaxAttempts"
    ORDER BY "Priority" DESC, "AvailableOn", "Id"
    LIMIT @slots
    FOR UPDATE SKIP LOCKED
)
UPDATE t_vibecommerce_core_email_jobs AS j
SET "Status" = 30,
    "LeaseToken" = gen_random_uuid(),
    "LeaseUntil" = now() + @lease_duration,
    "WorkerId" = @worker_id,
    "LatestUpdatedOn" = now()
FROM picked
WHERE j."Id" = picked."Id"
RETURNING j."Id", j."LeaseToken";
~~~

1. Commit nhận việc trước khi gọi SMTP. Kiểm tra lại hạn và tài khoản. Lỗi dựng thư do dữ liệu chuyển Failed. Thiếu cấu hình SMTP thì tạm dừng nhận việc và báo chuông, không tăng lượt thử.
2. Ngay trước khi gửi, cập nhật Claimed → Sending theo Id, token và lease còn hiệu lực. Tăng `AttemptCount` và thêm attempt trong cùng transaction. Chỉ gọi transport khi cập nhật đúng một dòng và commit thành công.
3. Ngay sau phản hồi, hoàn tất attempt và job trong một transaction theo Id, token, trạng thái Sending. Nếu không cập nhật được dòng nào thì không ghi đè, log cảnh báo. Nếu DB lỗi sau khi provider đã nhận, chỉ thử lại thao tác ghi kết quả, không gửi lần hai.
4. Recovery quét định kỳ job hết hạn và lease cũ. Sending hết lease chuyển Unknown và đóng attempt trong cùng transaction. Claimed trả về Retrying. Khi dừng host, ngừng nhận job và chờ lần gửi đang chạy trong giới hạn.

## 06. Chính sách gửi và retry

- Giữ quy tắc TLS đang có trong working tree: bắt buộc TLS và kiểm tra chứng chỉ, trừ khi cửa hàng bật "Cho phép kết nối không an toàn". Chặn CR/LF trong tiêu đề và địa chỉ.
- Thêm `SmtpFromAddress`, `SmtpFromName`, `SmtpReplyTo` vào màn hình Email gửi đi. Để trống thì dùng `SmtpUsername` như hiện nay. Cần thiết vì nhiều dịch vụ SMTP có tên đăng nhập không phải địa chỉ email. Bỏ bước xác thực khi không có tên đăng nhập.
- Thư gồm cả text/plain và HTML. Chuyển các thư đang ghép chuỗi HTML sang component Razor để biến được encode tự động. `OrderEmailToCustomer` nhận dữ liệu đã chụp thay cho entity `Order`.
- Chuỗi mới có bản dịch trong ba file `Module.Localization/Resources/{vi-VN,ja-JP,ko-KR}.json`. Giữ phiên bản template cũ cho tới khi job dùng nó kết thúc.

Phân loại kết quả với MailKit:

| Tình huống | Kết quả |
|---|---|
| Không kết nối được, lỗi TLS | Retry |
| Sai tài khoản SMTP | Retry, tạm dừng Worker 5 phút, báo chuông |
| Máy chủ trả 4xx | Retry |
| Máy chủ trả 5xx, địa chỉ không hợp lệ | Failed |
| Timeout hoặc mất kết nối trong lúc gửi nội dung | Unknown |
| Máy chủ đã nhận, lỗi khi ngắt kết nối | Accepted |

- Tối đa sáu lần thử. Retry đặt `AvailableOn` trong DB, có jitter nhỏ và không vượt hạn. Không sleep giữ slot.
- Không tự đổi provider khi kết quả chưa rõ. Unknown luôn đối soát thủ công trong P0.

### Cấu hình

Trong DB, sửa ở "Hệ thống > Cài đặt > Email gửi đi", có hiệu lực ở cả bốn host ngay khi lưu:

| Khóa | Mặc định | Ý nghĩa |
|---|---|---|
| `Emails.WorkerEnabled` | true | Tắt để dừng gửi, job vẫn được ghi |
| `Emails.QueuedTypes` | trống | Các loại thư đã chuyển sang queue, dùng khi triển khai từng bước |
| `Emails.Enabled.{type}` | theo mục 02 | Công tắc từng loại thư cho khách |
| `Emails.MaxPerMinute` | 60 | Hạn mức gửi, dành sẵn 20% cho critical |

Tham số kỹ thuật trong `appsettings` của BackOfficeApi, kiểm tra khi khởi động:

~~~json
{
  "EmailQueue": {
    "CriticalConcurrency": 2,
    "TransactionalConcurrency": 3,
    "CriticalPollMs": 500,
    "IdlePollMs": 2000,
    "LeaseSeconds": 120,
    "SendTimeoutSeconds": 30,
    "RecoverySeconds": 30,
    "MaxAttempts": 6,
    "RetryDelaysSeconds": [10, 30, 120, 600, 1800]
  }
}
~~~

Hạn mức gửi tính trong một tiến trình Worker, đúng với mô hình triển khai hiện tại. Chạy nhiều BackOfficeApi thì phải chia hạn mức cho từng tiến trình.

## 07. BackOffice · Email Center

Trang `/email-jobs`, mục "Hệ thống > Tích hợp và dữ liệu > Nhật ký email". Dùng `DataTable`, `FilterBar`, `StatusDot` như các danh sách khác. Lọc theo thời gian, lane, trạng thái, loại thư, mã nghiệp vụ. Hiện người nhận đã che, số lần thử, lịch gửi tiếp, mã lỗi.

Chi tiết là route dialog `/email-jobs/:id`: timeline các lần thử, phản hồi của máy chủ thư, liên kết tới đơn hàng hoặc vận đơn theo quyền, quan hệ job gốc và bản gửi lại. Phía trên danh sách có số đang chờ, tuổi job đến hạn lâu nhất, số cần đối soát và lần chạy gần nhất của Worker. Giao diện đủ bốn ngôn ngữ en, vi, ja, ko.

| Route | Quyền | Hành vi |
|---|---|---|
| `POST api/email-jobs/grid`, `GET api/email-jobs/{id}`, `GET api/email-jobs/summary` | `mail.view` | Danh sách, chi tiết kèm attempts, số liệu tổng quan |
| `POST api/email-jobs/{id}/retry` | `mail.manage` | Chỉ Failed còn hạn. Thêm một lượt, giữ lịch sử, đưa về Retrying |
| `POST api/email-jobs/{id}/cancel` | `mail.manage` | Chỉ Pending hoặc Retrying |
| `POST api/email-jobs/{id}/reconcile` | `mail.manage` | Chỉ Unknown. Đánh dấu Accepted hoặc Failed, bắt buộc ghi bằng chứng |
| `POST api/email-jobs/{id}/resend` | `mail.manage` | Chỉ Accepted của thư nghiệp vụ. Tạo job con với khóa mới và `ParentId` |

- Controller mỏng trong `Core.BackOfficeApi`, logic trong `IEmailJobAdminService` (`Core.BackOffice`). Hai quyền khai báo trong `StandardPermissionProvider`, không cấp sẵn cho vai trò nào ngoài admin.
- Mọi thay đổi yêu cầu `reason` và `requestId`, kiểm tra trạng thái bằng UPDATE có điều kiện, ghi `EmailJobAction` trong cùng transaction. `AuditLogFilter` vẫn ghi dòng audit chung như mọi API. Gửi lại cùng `requestId` và cùng nội dung trả kết quả cũ, khác nội dung trả 409.
- Thêm `ResultErrors.Conflict` và ánh xạ 409 trong `ResultActionExtensions`. Giao diện gặp 409 thì tải lại và thông báo.
- Không trả payload, nội dung thư, địa chỉ đầy đủ hay lỗi nguyên văn của máy chủ.
- Không retry hoặc resend thư mời và đặt lại mật khẩu. Dùng nút gửi lại lời mời hoặc đặt lại mật khẩu sẵn có.
- Khi tạo nhân viên hoặc tài khoản portal kèm lời mời, thông báo "không gửi được thư" đổi thành "đã xếp hàng gửi", kèm liên kết tới nhật ký nếu có quyền.

## 08. Theo dõi và triển khai

- Chuông cho nhân viên: loại mới `email-problem`, quyền `mail.view`, im lặng 24 giờ cho cùng nguyên nhân. Báo khi có Unknown, sai cấu hình SMTP hoặc job critical chờ quá 5 phút.
- Log gồm jobId, attemptNo, traceId, errorCode. Không log địa chỉ email. Các dòng log hiện đang ghi địa chỉ trong `GiftCardEmailService`, `ReturnRequestService`, `AffiliateEmailService` được bỏ khi chuyển đổi.
- Dev: hướng dẫn chạy một SMTP sink cục bộ, tắt và bật Worker, giả lập lỗi, truy vấn kiểm tra hàng đợi.

Thứ tự triển khai trên VPS:

1. Tạo thư mục khóa dùng chung, thêm biến môi trường, chạy migration.
2. Deploy cả bốn host. Lúc này `Emails.QueuedTypes` còn trống, thư vẫn gửi theo đường cũ.
3. Kiểm tra Worker hoạt động trong Email Center, rồi thêm từng loại thư vào `Emails.QueuedTypes`. ORDER_PLACED chỉ có đường queue, vì đường cũ đang tắt.
4. Khi mọi loại đã chuyển và ổn định, xóa đường gửi cũ và `Emails.QueuedTypes` ở một commit riêng.

Khi một loại thư đã chuyển, Worker dừng thì job vẫn được ghi. Không quay về gửi trực tiếp khi enqueue lỗi. Rollback: bỏ loại thư khỏi danh sách, để Worker xử lý hết job đã có và đối soát Unknown. Dừng khẩn cấp: tắt `Emails.WorkerEnabled`. Không drop bảng chứa job.

## 09. Kiểm thử nghiệm thu

Thêm vào `test/VibeCommerce.IntegrationTests`, chạy trên PostgreSQL thật bằng Testcontainers như các test hiện có. Kiểm thử SMTP bằng một máy chủ SMTP giả trong test, trả được mã lỗi và ngắt kết nối sau DATA, tương tự `Receiver` trong `WebhookTests`. Không cần thư viện mới.

| ID | Kịch bản | Kết quả bắt buộc |
|---|---|---|
| M01 | Migration DB mới và có dữ liệu | Không sinh thư lịch sử, không hỏng checkout |
| M02 | Checkout khi Worker tắt | Đơn và job cùng commit, chưa có cuộc gọi SMTP |
| M03 | Lỗi insert job hoặc rollback đơn, enqueue ngoài transaction | Không có đơn thiếu job, không gửi thư, enqueue ngoài transaction báo lỗi |
| M04 | Return URL và IPN của cùng giao dịch đến đồng thời | Một Payment, một job. Payload xung đột bị phát hiện |
| M05 | Hai Worker lấy 100 job | Không cùng sở hữu lease, mỗi job chỉ gọi transport một lần |
| M06 | Crash sau Claimed trước Sending | Recovery nhận lại, token cũ không thể bắt đầu gửi |
| M07 | Mất kết nối sau DATA hoặc crash lúc Sending | Unknown, không gửi tự động lần hai, đối soát được |
| M08 | Lỗi tạm thời rồi thành công | Retry đúng hạn, hai attempts, một Accepted |
| M09 | Lỗi tạm thời liên tục và lỗi vĩnh viễn | Tối đa sáu attempts, lỗi vĩnh viễn dừng ngay |
| M10 | Job đặt lại mật khẩu quá hạn, tài khoản bị khóa, lời mời khi tài khoản đã có mật khẩu | Không gọi transport, không gửi lại được từ Email Center |
| M11 | Transactional tồn nhiều và critical đến sau | Critical có slot riêng, không vượt hạn mức |
| M12 | SMTP giả lập với bốn ngôn ngữ | Đúng locale, dữ liệu đã chụp, link đúng tên miền cấu hình, HTML được encode, có text/plain |
| M13 | Thiếu quyền, API key thiếu quyền, ID không tồn tại | 403 hoặc 404, không lộ dữ liệu |
| M14 | Double click resend, retry đồng thời với cancel | Không nhân đôi job con, trạng thái đúng, đủ lịch sử thao tác |
| M15 | Quét log, API, payload | Không có mã đặt lại mật khẩu, mã thẻ quà tặng, mật khẩu SMTP hoặc địa chỉ chưa che |
| M16 | Chuyển từng loại thư sang queue rồi rollback | Không gửi kép, không mất job, đăng nhập và đặt hàng vẫn hoạt động |
| M17 | Email Center trên trình duyệt | Lọc, phân trang, xem attempts, phân biệt retry với resend, xử lý 409 |
| M18 | Mã tạo ở BackOfficeApi, dùng ở FrontStoreWeb và FrontStoreApi | Đặt mật khẩu thành công cho người bán, shipper và khách |
| M19 | Chia sẻ wishlist khi chưa đăng nhập và quá 5 lần/ngày | Bị từ chối, không tạo job |

Repo chưa có Playwright. M17 kiểm tra thủ công trên trình duyệt và ghi bằng chứng, trừ khi SPEC Live Chat được duyệt phương án thêm Playwright (C6) thì dùng chung.

## 10. Thứ tự thực hiện

1. Chạy baseline build và test, ghi lỗi có sẵn.
2. Bộ khóa dùng chung và M18. Phần này sửa lỗi độc lập, có thể phát hành riêng.
3. Migration, `Enqueue`, sửa ranh giới transaction. Hoàn thành M01–M04.
4. Transport SMTP, template, Worker, lease, recovery, hạn mức và kiểm thử sự cố.
5. ORDER_PLACED, đặt lại mật khẩu và lời mời, sau đó bốn loại thư mới của D2.
6. Email Center, quyền, chuông, bản dịch.
7. Chuyển các thư còn lại (D5, D6).
8. Chạy build, toàn bộ test, `npm run check:i18n`, kiểm tra diff.

## 11. Điều kiện hoàn thành và báo cáo

- Migration áp dụng được, `dotnet ef migrations has-pending-model-changes` sạch, luồng đặt hàng → queue → Worker → SMTP sink chạy thật trong môi trường test.
- Mỗi API mới có `/// <summary>` và `[ProducesResponseType<T>]`. Chạy lại `node scripts/export-openapi.mjs` để cập nhật `docs/api`.
- Cập nhật `docs/guide/index.html` (cả tiếng Việt và tiếng Anh): sơ đồ gửi thư, cấu hình, xử lý Unknown, dừng Worker, rollback. Cập nhật mục Outgoing email trong CLAUDE.md, `deploy/vibecommerce.env.example` và các file systemd. Không thêm hướng dẫn `.md` mới.
- Báo cáo file đã thay đổi, quyết định khác SPEC, lệnh đã chạy, trạng thái Pass/Fail/Chưa chạy cho M01–M19 và lỗi còn lại. Không tự deploy hoặc báo hoàn thành khi chưa kiểm chứng.

### Tham chiếu kỹ thuật

- [PostgreSQL SELECT và SKIP LOCKED](https://www.postgresql.org/docs/current/sql-select.html)
- [PostgreSQL INSERT và ON CONFLICT](https://www.postgresql.org/docs/current/sql-insert.html)
- [EF Core transactions](https://learn.microsoft.com/ef/core/saving/transactions)
- [Scoped services trong BackgroundService](https://learn.microsoft.com/dotnet/core/extensions/scoped-service)
- [Cấu hình Data Protection](https://learn.microsoft.com/aspnet/core/security/data-protection/configuration/overview)
