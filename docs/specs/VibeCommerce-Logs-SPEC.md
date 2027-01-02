# VibeCommerce · SPEC nhật ký thao tác BackOffice

Phiên bản 1.1 (chờ duyệt, 03/01/2027) · Claude Code · ASP.NET Core 11, EF Core, PostgreSQL

Bản 1.1 đã đối soát với source ở commit `91931cd`. Mục 00 nêu các đề xuất cần duyệt; nội dung từ mục 01 trở đi viết theo các đề xuất đó.

## 00. Đối soát với hệ thống hiện tại

### Đã có sẵn

Hệ thống đã có nhật ký, nên P0 là **bổ sung phần còn thiếu**, không làm lại từ đầu.

| Thành phần | Hiện ghi gì | Còn thiếu so với SPEC |
|---|---|---|
| Bảng `t_vibecommerce_core_audit_logs`, `IAuditLogger` | Đăng nhập, sai mật khẩu, khóa, 2FA, đổi mật khẩu. Ghi bằng scope riêng | Ghi lỗi thì chỉ log, không chặn thao tác |
| `AuditLogFilter` (BackOfficeApi) | Mọi request thay đổi dữ liệu: ai, đường dẫn, mã HTTP, IP | Không có giá trị trước/sau, không có lý do |
| Trang `/audit-log`, quyền `audit-log.view` | Danh sách, lọc theo loại, kết quả, thời gian | Không có chi tiết, không xem được theo đối tượng |
| `Security.AuditLogRetentionDays` | Tự xóa dòng cũ hơn 180 ngày (chỉnh được 30–3650) | Xem A6 |
| Sổ riêng của nghiệp vụ: `OrderHistory`, `StockMovement`, `PaymentRefund`, `EmailJobAction`, `ConversationAssignment` | Đầy đủ theo từng nghiệp vụ | Không gom về một chỗ |
| `ProductPriceHistory` | Giá **sau** khi đổi, người đổi | Không có giá trước, không có lý do. Không màn hình hay API nào đọc bảng này |

### Quyết định cần duyệt

| # | Câu hỏi | Đề xuất |
|---|---|---|
| A1 | SPEC gốc tạo mới hai bảng `activity_logs` và `security_events`. Làm vậy sẽ trùng với bảng đang có. Chọn cách nào? | Giữ bảng hiện có cho **đăng nhập, truy cập và request**. Thêm một bảng `AuditEvent` cho **thay đổi nghiệp vụ** có trước/sau và lý do. Không dùng tên "activity log" vì đã có `Module.ActivityLog` (lượt xem sản phẩm) |
| A2 | Không ghi được nhật ký thì có chặn thao tác không? Hiện tại là không | Chặn với các thao tác ở mục 03, vì ghi chung transaction. Các request còn lại giữ như hiện nay |
| A3 | Bắt buộc chọn lý do khi nào? Mỗi lần đổi giá hoặc đổi quyền nhân viên sẽ thêm một ô phải chọn | Bắt buộc theo SPEC gốc: đổi giá, điều chỉnh kho, hủy đơn, hoàn tiền, đổi quyền. Một lần lưu hoặc một file nhập dùng một lý do. Phần mềm gọi bằng API key không gửi lý do thì ghi `integration` |
| A4 | Có ghi vết mỗi lần nhân viên **xem** chi tiết khách hàng không? | Không ở P0. Màn hình đơn hàng, giao hàng, chat cũng hiện thông tin khách, nên chỉ ghi ở trang khách hàng sẽ gây hiểu nhầm là đã kiểm soát đủ. P0 ghi vết **xuất dữ liệu** |
| A5 | Chống sửa, xóa nhật ký bằng tài khoản PostgreSQL riêng hay trigger? Hiện cả bốn host và migrator dùng chung một tài khoản, cũng là chủ database, nên thu quyền không có tác dụng | P0 dùng trigger từ chối UPDATE, DELETE, TRUNCATE trên `AuditEvent`; không phải đổi gì trên VPS. Tách tài khoản chuyển sang P2 |
| A6 | SPEC gốc không tự xóa ở P0, nhưng hệ thống đang xóa sau 180 ngày | Giữ nguyên với đăng nhập và request, vì có IP và email. `AuditEvent` không tự xóa ở P0 |
| A7 | Bốn quyền `audit.list`, `audit.detail`, `audit.history`, `security.list` hay gọn hơn? | Hai quyền: `audit-log.view` có sẵn cho thay đổi nghiệp vụ, thêm `security-log.view` cho đăng nhập và IP. Migration cấp quyền mới cho các vai trò đang có `audit-log.view`, để không ai mất quyền |
| A8 | Hai người cùng sửa giá: hiện người lưu sau đè người lưu trước, không báo | Form gửi kèm giá lúc mở. Giá đã khác thì trả 409. Không dùng `xmin` cho cả sản phẩm, vì mỗi lần bán hàng cũng cập nhật dòng sản phẩm và sẽ báo xung đột sai |

### Khác biệt với SPEC 1.0

| SPEC 1.0 | Thực tế trong source | Điều chỉnh |
|---|---|---|
| Nhiều cửa hàng, `scope_type`, `scope_key`, quản lý X và Y | Hệ thống một cửa hàng. Vendor là người bán và không vào được BackOffice | Bỏ scope. L10 đổi thành kiểm tra theo quyền, L17 bỏ phần đổi cửa hàng |
| Schema `audit`, ID chuỗi `evt-701` | Bảng `t_vibecommerce_{module}_{entity}`, cột PascalCase, khóa `bigint`, enum lưu số | Theo quy ước repo |
| Mã `PRODUCT.PRICE_CHANGED` | Nhật ký hiện dùng chữ thường: `auth.login`, `pos.sale.create` | `product.price-changed` |
| `/api/admin/audit-logs`, cursor | `POST api/audit-logs/grid`, phân trang theo trang, sắp thêm theo `Id` khi trùng | Giữ `api/audit-logs` và grid. Bỏ cursor |
| `AuditContext` scoped tạo trước authorization | `AuditLogger` đã lấy người dùng, IP và API key qua `IHttpContextAccessor`. IP thật nhờ `ASPNETCORE_FORWARDEDHEADERS_ENABLED` | Dùng lại. Tác vụ nền truyền người thực hiện tường minh |
| `SaveChangesInterceptor` tự ghi CRUD còn lại | Một `VibeDbContext` dùng chung cho bốn host, context lấy từ pool, `UserManager` tự lưu. `AuditLogFilter` đã có vết cho mọi request còn lại | Không thêm interceptor. Ghi tường minh, dùng test để bắt chỗ bỏ sót (mục 04) |
| Retry của SaveChanges | Repo không bật `EnableRetryOnFailure` | Bỏ. Chỉ xử lý client gửi lại |
| Callback hoàn tiền từ cổng thanh toán | Không có callback. Kết quả đến từ câu trả lời trực tiếp, nút kiểm tra lại hoặc nhân viên chốt bằng tay | L14 kiểm tra các đường này |
| Xuất dữ liệu khách hàng | Không có chức năng này. Nhưng **xuất đơn hàng** chứa tên, email, điện thoại và địa chỉ khách | `order.exported` thay cho `CUSTOMER.EXPORT_*` |
| Khóa và mở khóa tài khoản khách | Khách chỉ có xóa. Nhân viên, người bán và shipper có bật/tắt | `USER.LOCKED` áp dụng cho ba loại sau |
| Trace, request ID, correlation ID | Chưa lưu trong nhật ký. Email Queue đã lưu trace ID từ `Activity` | Lưu một `TraceId` ở cả hai bảng |
| Request logging, Serilog | Chỉ có `ILogger` ra console, xem bằng `journalctl`. Không có access log, kể cả ở Caddy | P0 không thêm. Nếu sau này bật access log thì phải bỏ query string, vì có mã đặt lại mật khẩu và mã kết nối chat |
| Cảnh báo vận hành sẵn có, metric | Chưa có metric. Có chuông thông báo cho nhân viên | Ghi thất bại thì log lỗi và báo chuông. Metric ở P1 |
| Drawer, tab Lịch sử | Trang chi tiết của BackOffice là hộp thoại; trang sản phẩm chia theo mục | Chi tiết là hộp thoại có địa chỉ riêng, lịch sử là một mục trong trang |
| Không suy ra quyền từ role tên Admin | Role `admin` của hệ thống luôn có mọi quyền | Giữ. Role khác phải được cấp |

### Lỗi có sẵn, xử lý trong phạm vi SPEC

- **Xuất danh sách đơn hàng không để lại dấu vết nào.** `AuditLogFilter` bỏ qua đường dẫn kết thúc bằng `/grid` hoặc `/export`, nên `POST api/orders/export` không được ghi, dù file có email, điện thoại và địa chỉ của khách.
- **Request bị từ chối quyền không được ghi.** Authorization chạy trước `AuditLogFilter`. Yêu cầu bị chặn vì chưa bật 2FA hoặc vì dùng API key cũng vậy.
- **Đăng nhập sai với email không tồn tại lưu nguyên chuỗi người dùng gõ.** Có khi đó là mật khẩu gõ nhầm ô. Chuyển sang lưu dạng che bằng `EmailPrivacy`.
- **Vài thao tác lưu nhiều lần không có transaction bao ngoài**: sửa sản phẩm (sản phẩm rồi bản dịch), sửa vai trò (tên rồi quyền), sửa nhân viên. Lỗi giữa chừng để lại dữ liệu lưu một nửa. Ghi nhật ký chung transaction sẽ sửa luôn.

## 01. Lệnh thực hiện

> Đọc toàn bộ SPEC và CLAUDE.md. Lập kế hoạch ngắn rồi triển khai P0 xuyên suốt từ migration đến BackOffice và kiểm thử. Cập nhật tài liệu theo mã thực tế, báo cáo theo mục 11. Chỉ triển khai P1 và P2 khi được yêu cầu.

**Nghiệm thu chính.** Nhân viên A đổi giá một sản phẩm từ 15.000.000 xuống 1.500.000 VND. Quản lý mở mục Lịch sử thay đổi của sản phẩm, thấy đúng một sự kiện ghi người thực hiện, giờ, lý do và giá trước/sau. Nhân viên không có quyền `audit-log.view` không xem được, kể cả khi biết ID. Nếu PostgreSQL từ chối ghi nhật ký, giá cũ được giữ nguyên. Một lần thử bị từ chối quyền có dấu vết riêng ở phần Bảo mật và không xuất hiện như một lần đổi giá.

### Điều kiện trước khi bắt đầu

- Làm trên nhánh riêng, **sau khi phần chat đang làm dở (`feature/chat-p1`) vào `main`**, vì cả hai cùng sửa `ChatAgentService`.
- Giữ .NET 11, EF Core 11, thư viện UI hiện có. Không thêm package, broker, Seq, Loki hay Redis.
- Không triển khai production, không đổi quyền trên DB thật. Không tạo nghiệp vụ còn thiếu để phục vụ việc ghi nhật ký.
- Không sửa luồng bán hàng POS. POS đã tự ghi `pos.*` và `auth.pos.*`, giữ nguyên.

### Nơi đặt code

| Project | Nội dung |
|---|---|
| `Module.Core` | Entity `AuditEvent`, `IAuditTrail`, danh mục action và field được phép, bổ sung cột cho `AuditLog` |
| `Module.Core.BackOffice` | Đọc nhật ký, kiểm tra quyền, ghi lần bị từ chối |
| `Module.Core.BackOfficeApi` | Controller mỏng, `AuditLogFilter` |
| Service admin của từng module | Gọi `IAuditTrail.Record` trong transaction của nghiệp vụ |
| `src/BackOfficeWeb` | Trang `/audit-log`, hộp thoại chi tiết, mục Lịch sử thay đổi, ô chọn lý do |

`IAuditTrail` nằm ở Core vì tác vụ tự hủy đơn và luồng giao hàng chạy trong module Core.

## 02. Phạm vi và nơi lưu

| Loại | Nội dung | Nơi lưu |
|---|---|---|
| Thay đổi nghiệp vụ | Ai đổi gì, trước/sau, lý do | `t_vibecommerce_core_audit_events` (mới) |
| Đăng nhập, truy cập, request | Đăng nhập, bị từ chối, xem chi tiết nhật ký, mọi request thay đổi dữ liệu kèm mã HTTP | `t_vibecommerce_core_audit_logs` (có sẵn) |
| Lỗi kỹ thuật | Exception, mã lỗi | `ILogger`, xem bằng `journalctl` |

Một thao tác có **một** sự kiện nghiệp vụ. Dòng request tương ứng vẫn nằm ở phần kia và nối với nhau bằng `TraceId`. Nhờ đó khoảng 340 endpoint thay đổi dữ liệu của BackOffice luôn có dấu vết, kể cả chỗ chưa có sự kiện chi tiết.

| Mốc | Kết quả |
|---|---|
| P0 · Thực hiện ngay | Các sự kiện ở mục 03, màn hình đọc, phân quyền, migration, kiểm thử |
| P1 · Sau P0 | Xuất nhật ký có kiểm soát, cảnh báo qua Email Queue, metric, chính sách lưu và lưu trữ cho `AuditEvent`, sự kiện cho thẻ quà tặng, điểm thưởng, chi trả affiliate |
| P2 · Theo nhu cầu | Tài khoản PostgreSQL riêng cho migrator và cho host, bản sao độc lập, chia partition khi có số liệu tải |

Ba nghiệp vụ tiền để ở P1 vì đã có sổ riêng: `RewardPointsHistory`, `GiftCardUsage`, `AffiliatePayout`.

## 03. Danh mục sự kiện P0

Mức mặc định là `info`. Nếu một lần lưu vừa đổi giá vừa đổi tên, chỉ ghi `product.price-changed` kèm cả hai trường.

| Nghiệp vụ | Mã sự kiện | Dữ liệu được phép | Mức | Lý do |
|---|---|---|---|---|
| Sản phẩm | `product.created`, `product.updated`, `product.deleted`, `product.published`, `product.unpublished` | SKU, tên, trạng thái, danh mục, thương hiệu, người bán | Xóa: warning | Không |
| Giá | `product.price-changed` | Giá, giá gốc, giá khuyến mãi và thời hạn, tiền tệ | warning | Bắt buộc |
| Bảng giá, giảm giá | `price-list.changed`, `discount.changed` | Tên, bật/tắt, thời hạn, mức giảm, số dòng giá thay đổi | warning | Không |
| Kho | `inventory.adjusted`, `inventory.count-approved` | Kho, số lượng trước/sau, ID dòng sổ kho. Không ghi giá vốn | warning | Bắt buộc với điều chỉnh |
| Đơn hàng | `order.status-changed`, `order.canceled`, `order.address-changed`, `order.lines-changed` | Trạng thái, tổng tiền trước/sau, `addressChanged`. Không chép địa chỉ | Hủy: warning | Bắt buộc khi hủy |
| Hoàn tiền | `refund.requested`, `refund.completed`, `refund.failed` | ID hoàn tiền, số tiền, tiền tệ, thủ công hay qua cổng | critical | Bắt buộc, đã có sẵn |
| Tài khoản | `user.created`, `user.deleted`, `user.enabled`, `user.disabled`, `user.password-reset-requested`, `user.two-factor-reset` | ID, loại tài khoản, trạng thái | warning | Không |
| Phân quyền | `user.roles-changed`, `role.created`, `role.deleted`, `role.permissions-changed` | Vai trò và quyền được thêm, bị bớt | critical | Bắt buộc |
| Thiết lập | `setting.updated`, `payment.config-changed`, `api-key.created`, `api-key.changed`, `api-key.revoked`, `webhook.changed` | Tên cấu hình; giá trị chỉ khi tên nằm trong danh sách cho phép, còn lại `changed: true` | Thanh toán, khóa: critical | Không |
| Dữ liệu | `order.exported`, `order-lines.exported`, `sample-data.loaded` | Số dòng, tên các bộ lọc đã dùng, bộ dữ liệu mẫu | critical | Không |
| Email | `mail.retried`, `mail.canceled`, `mail.reconciled`, `mail.resent` | ID job gốc và job con, trạng thái | warning | Dùng lý do của `EmailJobAction` |
| Chat | `chat.claimed`, `chat.transferred`, `chat.status-changed` | ID cuộc chat, nhân viên và trạng thái trước/sau | info | Dùng lý do khi chuyển |
| Bảo mật (bảng có sẵn) | `auth.*` như hiện nay, thêm `access.denied`, `audit.detail-viewed` | Quyền bị thiếu, đường dẫn mẫu, mã HTTP, IP | | |

- Mã lý do là danh sách cố định theo từng nhóm, dịch ở BackOffice. Chọn "Khác" thì phải ghi chú.
- `inventory.adjusted` chỉ ghi khi điều chỉnh tay. Nhập, xuất, chuyển kho và bán hàng đã có `StockMovement`.
- Đơn hàng chỉ ghi khi nhân viên hoặc tác vụ hệ thống đổi trạng thái. Thay đổi do khách thanh toán và do hãng vận chuyển vẫn nằm trong `OrderHistory`.
- Nạp dữ liệu mẫu xóa dữ liệu bán hàng nên phải có sự kiện riêng. Script SQL không đụng tới hai bảng nhật ký.

## 04. Ghi sự kiện trong .NET

1. `IAuditTrail.Record(action, target, before, after, reason)` thêm `AuditEvent` vào `VibeDbContext` của bên gọi. Giống `IEmailQueue.Enqueue`, gọi ngoài transaction thì ném lỗi, để không thể có thay đổi mà thiếu sự kiện. `BeginTransaction()` của repository tự tham gia transaction đang mở.
2. Các service hiện chưa mở transaction và phải được bao lại: `ProductAdminService`, `ProductPriceAdminService`, `PriceListAdminService`, `CartRuleAdminService`, `ProductDiscountAdminService`, `RoleAdminService`, `StaffAdminService` (trừ lúc tạo), `CustomerAdminService`, `InventoryAdminService`, `ApiKeyAdminService`, `WebhookAdminService`, `PaymentProviderAdminService` và các service lưu cài đặt. `ProductCsvService` lưu qua `SaveAll`, nên transaction phải mở từ bên ngoài.
3. **Làm mới bộ nhớ đệm sau khi commit, không phải trong transaction.** `IPermissionService.Invalidate()` và `IConfigurationRoot.Reload()` đang chạy ngay sau `SaveChanges`. Nếu giữ nguyên chỗ cũ, request khác có thể nạp lại giá trị chưa đổi. Xóa file ảnh cũng chuyển ra sau commit. `pg_notify` đã tự chờ commit.
4. Giá trị trước lấy từ `ChangeTracker` theo danh sách field của action. Field không đăng ký không bao giờ được đọc. Bỏ qua khi không có gì đổi. Tạo mới có `Before = null`, xóa (kể cả xóa mềm) có `After = null`. Với ID do DB sinh, lưu entity trước, ghi sự kiện sau, trong cùng transaction.
5. Giá sản phẩm được ghi ở **ba service**: form sản phẩm (gồm cả biến thể), bảng "Update prices" và nhập CSV. `ProductPriceHistory` được tạo ở đúng các chỗ này, nên đặt sự kiện tại cùng vị trí. Không xóa bảng cũ, không dựng lại lịch sử cũ.
6. Nhập CSV và "Update prices" ghi một sự kiện cho mỗi sản phẩm, chung một `OperationId`. Thao tác hàng loạt khác (`UpdateMany`, tối đa 500 sản phẩm) cũng vậy. Không lưu file.
7. Hoàn tiền: `refund.requested` ghi cùng lúc lưu `PaymentRefund`. `refund.completed` và `refund.failed` ghi trong transaction của `Apply`, chỉ khi dòng còn `Pending` nên bấm kiểm tra nhiều lần vẫn một sự kiện. Nếu ghi nhật ký lỗi, hoàn tiền giữ `Pending` và số tiền vẫn bị giữ, đúng cách đang làm với email. Hoàn tiền thủ công ghi cả hai sự kiện.
8. Email: ghi trong transaction của `Act`, giữ `EmailJobAction` để trả lại kết quả khi gửi trùng. Chat: `ChatAgentService.Change` đang ghi nhật ký **sau** commit, chuyển vào trong transaction.
9. Lệnh bị từ chối hoặc lỗi: `AuditLogFilter` đã ghi dòng request với mã 4xx, 5xx bằng scope riêng sau khi transaction hỏng. Không cần thêm cơ chế. Không tạo sự kiện nghiệp vụ cho thao tác thất bại.
10. `access.denied` ghi tại một chỗ bằng `IAuthorizationMiddlewareResultHandler`, cộng với hai filter chặn 2FA và API key. Chỉ ghi khi đã biết người gọi; 401 do hết phiên không ghi. Cùng người, cùng đường dẫn trong một phút thì gộp một dòng, vì trang BackOffice tự hỏi lại định kỳ.
11. Xuất đơn hàng: ghi sự kiện và commit **trước** khi trả file. Không ghi được thì không trả. Xem chi tiết nhật ký cũng theo cách này.
12. Không dùng `Task.Run` hoặc hàng đợi để ghi sự kiện nghiệp vụ.

**Bắt chỗ bỏ sót.** Test tích hợp gắn một interceptor chỉ có trong môi trường test: nếu giá, trạng thái đơn do admin đổi, quyền của vai trò hoặc cấu hình thanh toán thay đổi mà cùng transaction không có `AuditEvent`, test thất bại.

## 05. PostgreSQL

Migration bổ sung, tạo bằng `dotnet ef`. Không sửa dữ liệu cũ.

**`t_vibecommerce_core_audit_events`**

| Cột | Ghi chú |
|---|---|
| `Id` bigint, `OccurredOn` timestamptz | |
| `ActorType` | Staff 1, ApiKey 2, System 3 |
| `ActorId`, `ActorLabel` | Không có khóa ngoại. Nhãn giữ tại thời điểm thao tác; API key ghi `email (API: tên khóa)` như hiện nay |
| `Action`, `Severity` | Info 1, Warning 2, Critical 3 |
| `EntityType`, `EntityId`, `EntityLabel` | Nhãn là SKU, số đơn hoặc tên, để còn đọc được sau khi xóa. Khách hàng và nhân viên chỉ ghi ID |
| `Before`, `After`, `Metadata` jsonb | Chỉ field đã đăng ký. Phân biệt được thiếu, `null`, `0` và `false` |
| `ReasonCode`, `Reason` | Ghi chú tối đa 250 ký tự, che email bằng `EmailPrivacy.MaskAll` |
| `OperationId` uuid, `TraceId` | Nối các sự kiện của một lần lưu và dòng request |

- Không có cột `outcome`: sự kiện nằm chung transaction nên có mặt nghĩa là đã thành công. `refund.failed` là một kết quả nghiệp vụ đã ghi nhận.
- Unique `(OperationId, Action, EntityType, EntityId)`. Hoàn tiền dùng `RequestKey` và email dùng `RequestId` có sẵn để sinh `OperationId`; lệnh khác dùng ID mới. Gửi lại một form đã lưu thì không có gì đổi nên không sinh sự kiện.
- Index `(OccurredOn, Id)`, `(EntityType, EntityId, OccurredOn)`, `(ActorId, OccurredOn)`. Chỉ thêm GIN khi `EXPLAIN` cho thấy cần.
- Trigger `BEFORE UPDATE OR DELETE` theo dòng và `BEFORE TRUNCATE` theo câu lệnh, đều ném lỗi.
- Giới hạn 16 KB mỗi sự kiện. Danh sách quá dài thì ghi số lượng và phần đầu, không cắt giữa JSON.

**`t_vibecommerce_core_audit_logs`** thêm `TraceId` và index `(Action, CreatedOn)`.

Ví dụ một sự kiện trả về cho BackOffice:

~~~json
{
  "id": 701,
  "occurredOn": "2027-01-03T03:20:00Z",
  "actorType": 1,
  "actorId": 17,
  "actorLabel": "a@example.test",
  "action": "product.price-changed",
  "severity": 2,
  "entityType": "product",
  "entityId": "10001",
  "entityLabel": "IP17-256",
  "before": { "price": 15000000 },
  "after": { "price": 1500000 },
  "metadata": { "currency": "VND" },
  "reasonCode": "promotion",
  "traceId": "a27d1fa462ab407fa01a08ff8a691e21"
}
~~~

## 06. Bảo vệ dữ liệu

- Danh sách field khai báo trong code theo từng action. Cấu hình lưu trong `AppSetting` gồm cả mật khẩu SMTP và ID nội bộ, nên chỉ tên nằm trong danh sách mới được ghi giá trị. Cấu hình cổng thanh toán và hãng vận chuyển chỉ ghi `changed: true`.
- Không bao giờ ghi mật khẩu, hash, mã OTP, token, API key, cookie, mã thẻ quà tặng, email khách, địa chỉ, nội dung chat, link đặt lại mật khẩu hoặc body của request.
- `security-log.view` không cấp được cho API key, giống `staff.*`. Endpoint đọc đăng nhập và IP có `[NoApiKeys]`.
- Không có API sửa hoặc xóa. Đính chính bằng một sự kiện mới. Trigger chặn lỗi của ứng dụng, không chặn được người có quyền chủ database; SPEC và tài liệu phải nói rõ điều này.
- `EnableSensitiveDataLogging` chỉ bật ở Development, giữ nguyên.
- Nhật ký được sao lưu cùng database bằng `pg_dump` hiện có.

## 07. API đọc

| Endpoint | Quyền | Kết quả |
|---|---|---|
| `POST api/audit-logs/grid` | `security-log.view` | Đăng nhập, truy cập, request. Dữ liệu như hiện nay |
| `POST api/audit-events/grid` | `audit-log.view` | Danh sách tóm tắt, không có trước/sau |
| `GET api/audit-events/{id}` | `audit-log.view` và quyền của module | Chi tiết. Ghi `audit.detail-viewed` |
| `GET api/audit-events/entities/{type}/{id}` | `audit-log.view` và quyền của module | 20 sự kiện mới nhất của một đối tượng |

- Quyền của module: đơn hàng và hoàn tiền cần `orders.view`, nhân viên và vai trò cần `staff.view`, kho cần `inventory.view`, email cần `mail.view`, chat cần `support.manage`, thiết lập cần quyền quản lý tương ứng. Sản phẩm chỉ cần `audit-log.view`. Danh sách cũng lọc theo quyền này trước khi đếm và phân trang.
- Không đủ quyền module thì trả 404, không tiết lộ sự kiện có tồn tại.
- Bộ lọc dùng `FilterBar` có sẵn: người thực hiện, nhóm nghiệp vụ, action, mức độ, thời gian. Ô tìm kiếm theo nhãn đối tượng, email người thực hiện hoặc `TraceId`.
- Mọi endpoint cần `[RequirePermission]`, `<summary>` tiếng Anh và kiểu trả về có tên, vì `PermissionTests` và `ApiReferenceTests` kiểm tra.

## 08. BackOffice

- Trang `/audit-log` ("Hệ thống → Nhật ký thao tác") có hai tab: **Thay đổi** và **Đăng nhập và truy cập**. Mỗi tab chỉ hiện khi có quyền.
- Bấm một dòng mở hộp thoại `/audit-log/:id`: bảng trường, trước, sau; lý do; người thực hiện; mã trace; link tới đối tượng khi còn và khi có quyền. Tiền hiển thị theo tiền tệ ghi trong sự kiện.
- Mục **Lịch sử thay đổi** trong trang sản phẩm, đơn hàng và nhân viên, dùng chung một component. Trang đơn hàng giữ mục Hoạt động hiện có, mục mới chỉ thêm phần trước/sau.
- Ô chọn lý do thêm vào: giá sản phẩm (form, biến thể, "Update prices", nhập CSV), điều chỉnh kho, hủy đơn, vai trò, phân quyền nhân viên.
- Đối chiếu giá khi lưu (A8): form sản phẩm và "Update prices" báo giá hiện tại và để người dùng chọn lưu lại.
- Chữ giao diện viết bằng tiếng Anh, dịch ở `vi`, `ja`, `ko`. Nội dung người dùng nhập luôn hiển thị dạng chữ.
- P0 không có nút xuất nhật ký.

## 09. Triển khai và vận hành

1. Chạy toàn bộ test để có mốc. Làm trọn luồng đổi giá trước, gồm L02, L03, L05.
2. Migration, `IAuditTrail`, interceptor kiểm tra trong test. Sau đó lần lượt: giá và sản phẩm, đơn hàng và hoàn tiền, tài khoản và quyền, thiết lập, kho, email, chat.
3. API, giao diện, E2E, tài liệu: `docs/guide/index.html` (Việt và Anh), `CLAUDE.md`, `scripts/export-openapi.mjs`.
4. Deploy như hiện nay: dừng service, sao lưu, chạy migrator, khởi động lại. Quay về bản trước thì giữ bảng mới; bản cũ chạy được vì bảng chỉ thêm, nhưng thay đổi trong thời gian đó chỉ có dòng request.
5. Ghi nhật ký lỗi: log lỗi kèm action và `TraceId`, báo chuông tối đa một lần mỗi giờ. Người dùng thấy thông báo lưu không thành công, không thấy chi tiết kỹ thuật.
6. Theo dõi dung lượng bảng sau một tháng rồi mới chốt thời hạn lưu cho P1.

## 10. Kiểm thử nghiệm thu

PostgreSQL riêng qua Testcontainers như các test hiện có. E2E dùng `test/VibeCommerce.EndToEndTests`. Không dùng dữ liệu khách hàng thật.

| ID | Tình huống | Kết quả bắt buộc |
|---|---|---|
| L01 | Migration trên DB sạch và DB có dữ liệu | Không sửa dữ liệu cũ, không có lịch sử giả. Vai trò đang có `audit-log.view` được thêm `security-log.view` |
| L02 | Đổi giá 15 triệu xuống 1,5 triệu qua form, "Update prices", CSV và biến thể | Mỗi đường đúng một sự kiện, đúng người, tiền tệ, lý do, trước/sau |
| L03 | DB từ chối INSERT vào `AuditEvent` | Giá cũ giữ nguyên, bản dịch không lưu một nửa, có dòng request 500 |
| L04 | Lỗi sau `SaveChanges` và trước commit | Không có sự kiện. Dòng request vẫn được ghi |
| L05 | Hai nhân viên mở cùng giá rồi cùng lưu | Một thành công, một 409, không có sự kiện giả |
| L06 | Gửi lại cùng form, cùng yêu cầu hoàn tiền, cùng lệnh email | Không lặp nghiệp vụ, không trùng sự kiện. Đổi giá lần hai hợp lệ vẫn có sự kiện riêng |
| L07 | Tạo mới, xóa mềm, xóa thật, lưu không đổi gì | Đúng ID và trước/sau. Lưu không đổi gì thì không có sự kiện |
| L08 | Nhập CSV và sửa hàng loạt | Một sự kiện mỗi sản phẩm, chung `OperationId`, không lưu file |
| L09 | Đăng nhập sai, thiếu quyền, chưa bật 2FA, API key bị cấm | Mỗi trường hợp có dòng bảo mật đúng. Email không tồn tại được che |
| L10 | Nhân viên thiếu `audit-log.view` hoặc thiếu quyền module đọc danh sách, chi tiết, lịch sử | 403 hoặc 404. Không lộ số lượng, tên đối tượng |
| L11 | Chuỗi bí mật giả trong cấu hình SMTP, cổng thanh toán, ghi chú, exception | Không có trong hai bảng nhật ký, API, giao diện và log |
| L12 | UPDATE, DELETE, TRUNCATE trên `AuditEvent` bằng tài khoản của ứng dụng | Bị từ chối. INSERT trong nghiệp vụ vẫn chạy. Tác vụ dọn dẹp chỉ xóa bảng cũ |
| L13 | Gửi lại email trùng yêu cầu, chuyển chat | Một sự kiện mỗi thao tác, không có nội dung thư hoặc tin nhắn |
| L14 | Hoàn tiền qua cổng mất câu trả lời, bấm kiểm tra hai lần, chốt bằng tay | Một `requested`, một kết quả cuối |
| L15 | Nhiều sự kiện cùng thời điểm, đổi bộ lọc và trang | Thứ tự ổn định, không lặp dòng |
| L16 | Xem chi tiết một sự kiện nhiều lần | Mỗi lần một dòng `audit.detail-viewed`, không tự sinh thêm |
| L17 | E2E: đổi giá, mở lịch sử sản phẩm, mở chi tiết; xuất đơn hàng | Dữ liệu khớp nhau. Lần xuất có sự kiện với số dòng |
| L18 | Chạy lại checkout, POS, đăng nhập, BackOffice, chat, email | Không đổi hành vi ngoài phạm vi, không lộ stack trace |

## 11. Bàn giao cho chủ dự án

- Bảng đối chiếu từng nghiệp vụ → service → mã sự kiện → field → test. Nêu rõ đường ghi nào chỉ có dòng request.
- Build, toàn bộ unit, architecture, integration và E2E. Báo từng L01–L18: Đạt, Không đạt hoặc Chưa chạy, kèm lệnh đã dùng.
- Danh sách file, migration, quyền mới, cách kiểm tra trên máy và cách quay lại bản trước.
- Chỉ kết luận P0 đạt khi L01–L18 đều đã chạy và đạt.

### Tham chiếu

- [EF Core transactions](https://learn.microsoft.com/ef/core/saving/transactions)
- [PostgreSQL trigger](https://www.postgresql.org/docs/17/sql-createtrigger.html)
- [OWASP Logging Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)
