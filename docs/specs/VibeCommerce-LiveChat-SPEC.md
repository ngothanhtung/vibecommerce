# VibeCommerce · SPEC triển khai Live Chat CSKH

Phiên bản 1.1 (chờ duyệt) · 03/01/2027 · Claude Code · ASP.NET Core 11, PostgreSQL, SignalR

Bản 1.1 đã đối soát với source ở commit `642ffa0` cùng các thay đổi chưa commit. Nội dung từ mục 01 trở đi viết theo phương án đề xuất ở mục 00. Nếu anh/chị chọn khác, mục liên quan sẽ được sửa trước khi viết code.

## 00. Đối soát với hệ thống hiện tại

### Cần duyệt

| # | Câu hỏi | Đề xuất trong bản này |
|---|---|---|
| C1 | SPEC gốc cần một Hub chung cho khách và nhân viên. Hiện hai loại tài khoản đăng nhập ở hai host khác nhau, tên miền, cookie và bộ khóa riêng, không host nào nhận cả hai. Chọn cách nào? | Mỗi host một Hub, nối với nhau bằng PostgreSQL LISTEN/NOTIFY. Repo đã dùng cơ chế này để đồng bộ giữa các host. Không cần CORS, không cần token xuyên host |
| C2 | "FrontStore" gồm shop Razor (bốn theme) và hai shop headless Next.js, Nuxt. P0 làm giao diện nào? | Shop Razor với cả bốn theme. Store API, Next.js và Nuxt ở P1, dùng lại logic của P0 |
| C3 | Khách vãng lai đã có sẵn tài khoản guest với cookie `VibeUserGuid` sống 5 năm. Dùng lại hay tạo phiên riêng 24 giờ? | Dùng lại. Khách vãng lai chỉ đọc được cuộc chat trong 24 giờ kể từ tin cuối |
| C4 | `Module.SignalR` từng bị gỡ có chủ đích (CLAUDE.md). Có đồng ý đưa SignalR trở lại không? | Có. Phần server có sẵn trong ASP.NET Core, chỉ thêm gói npm `@microsoft/signalr` |
| C5 | Năm quyền `support.*` hay gọn theo quy ước repo? | Ba quyền: `support.view`, `support.handle`, `support.manage` |
| C6 | Repo chưa có Playwright hoặc test trình duyệt nào. Có thêm không? | Có, một project test riêng, chạy ở job CI riêng. SPEC Mail dùng chung |

### Khác biệt với SPEC 1.0

| SPEC 1.0 | Thực tế trong source | Điều chỉnh |
|---|---|---|
| Nhiều store, `store_id`, 404 khi khác store | Hệ thống một cửa hàng, không có `store_id` ở bất kỳ bảng nào | Bỏ `store_id` và các ca kiểm thử chéo store |
| Khóa người dùng phải phân biệt theo loại tài khoản | Khách, guest, nhân viên, người bán, shipper dùng chung bảng `users`, ID không trùng nhau | `customer_id` XOR `guest_id` thành một cột `CustomerId` |
| Bảng `creations` chống tạo trùng | POS đã giải quyết cùng bài toán bằng `ClientSaleId` và `RequestHash` trên chính bản ghi | Đặt `ClientRequestId`, `RequestHash` trên cuộc chat, bỏ bảng `creations` |
| `/hubs/chat` | Caddy và Vite chỉ chuyển tiếp `/api`, `/user-content` tới BackOfficeApi. FrontStoreWeb trả trang lỗi HTML cho đường dẫn ngoài `/api` | Hub đặt tại `/api/chat/hub` ở cả hai host |
| ID và seq dạng chuỗi | Mọi API của repo trả `bigint` dạng số, enum dạng số | Giữ quy ước repo |
| Schema `chat` | Tên bảng `t_vibecommerce_{module}_{entity}`, cột PascalCase | Đổi tên ở mục 04 |
| Redis backplane khi nhiều instance | NOTIFY đã phát tới mọi tiến trình | Bỏ Redis. Nhiều instance chỉ cần sticky session |
| Seller, shipper không có quyền CSKH | Các tài khoản này không đăng nhập được BackOffice, nhưng đăng nhập được ở shop | Chặn tại Hub và API của shop |
| Cờ `Chat.Enabled` | Cài đặt trong DB, các host tự nạp lại khi đổi | Giữ tên, đặt trong DB, mặc định tắt |

### Ba điểm kỹ thuật phải xử lý

- **Các lớp bảo vệ hiện có là MVC filter nên không áp dụng cho Hub.** Gồm `AccountAudienceFilter` (chặn người bán, shipper ở shop), `TwoFactorRequiredFilter`, `ApiKeyFilter`, `AuditLogFilter` và kiểm tra antiforgery. Hub phải tự kiểm tra tương đương.
- **`IWorkContext` và `IBackOfficeContext` đọc `HttpContext` của request**, không đáng tin cậy bên trong kết nối WebSocket. Service chat nhận người gọi qua tham số, không tự đọc context.
- **Kết nối sống lâu hơn phiên đăng nhập.** Cookie nhân viên được kiểm tra lại mỗi phút theo từng request, nhưng kết nối đang mở thì không. Quyền phải được kiểm tra ở mỗi lệnh và mỗi lần phát tin.

## 01. Lệnh thực hiện

> Đọc toàn bộ SPEC và CLAUDE.md. Triển khai P0 từ database đến giao diện, migration, kiểm thử và tài liệu vận hành. Sau khi lập kế hoạch ngắn, tiếp tục viết code và kiểm thử. Chỉ triển khai P1 hoặc P2 khi được yêu cầu. Báo cáo kết quả theo mục 10.

**Kịch bản nghiệm thu chính.** Khách mở shop, gửi câu hỏi về sản phẩm. Hai nhân viên cùng bấm nhận trong BackOffice, chỉ một người thành công. Khách rớt mạng khi nhân viên trả lời. Khi kết nối lại, khách thấy đúng một bản tin nhắn, đúng thứ tự. Nhân viên chuyển cuộc chat cho đồng nghiệp. Người cũ mất quyền đọc và gửi. Ghi chú nội bộ luôn riêng tư.

### Cấu trúc code

| Project mới | Nội dung |
|---|---|
| `src/Core/Modules/VibeCommerce.Module.Chat` | Entity, state machine, gửi tin, đánh dấu đọc, giới hạn tốc độ, phát và nghe NOTIFY |
| `src/BackOffice/Modules/VibeCommerce.Module.Chat.BackOffice` | Inbox, nhận, chuyển, đổi trạng thái, ghi chú, quyền |
| `src/BackOfficeApi/Modules/VibeCommerce.Module.Chat.BackOfficeApi` | Controller mỏng và Hub cho nhân viên |
| `src/FrontStore/Modules/VibeCommerce.Module.Chat.FrontStore` | Logic phía khách, card sản phẩm và đơn hàng. P1 dùng lại cho Store API |
| `src/FrontStoreWeb/Modules/VibeCommerce.Module.Chat.FrontStoreWeb` | Controller, Hub cho khách, widget, script |

Module Core phải có trong `modules.json` của cả bốn host, module FrontStore trong cả hai host storefront, vì `LayeringTests` kiểm tra điều này. Hub chỉ gọi service, không dùng repository. Không sửa POS, thanh toán, tồn kho.

Commit các thay đổi đang dở trước khi bắt đầu và làm trên nhánh riêng. Nếu làm cả hai SPEC, làm Mail trước, vì cả hai cùng cần `ResultErrors.Conflict` và chuông mới.

## 02. Phạm vi

| Mốc | Kết quả |
|---|---|
| P0 · Thực hiện ngay | Chat chữ trên shop Razor, khách vãng lai và đăng nhập, ngữ cảnh sản phẩm/đơn hàng, nhận và chuyển ca thủ công, trạng thái, ghi chú riêng, typing, đã đọc, số chưa đọc, đồng bộ mất mạng, phân quyền, kiểm thử |
| P1 · Sau P0 | Store API, Next.js và Nuxt; file riêng tư, quick replies, tags, đánh giá, trạng thái online, tự phân công, báo cáo, email khi offline (qua Email Queue), liên kết guest với tài khoản có xác minh |
| P2 · Theo nhu cầu | Nhiều instance với sticky session, AI chuyển tiếp cho người thật, tích hợp kênh bên ngoài |

P0 giả định mỗi host một tiến trình, đúng với các file systemd trong `deploy`. Mỗi hội thoại có một nhân viên phụ trách. Các giới hạn số bên dưới cấu hình được.

Ở P1, trình duyệt của hai shop headless không giữ token (token nằm trong cookie httpOnly của server Next.js/Nuxt). Khi đó cần một mã kết nối ngắn hạn do Store API cấp. Việc này không ảnh hưởng thiết kế P0.

## 03. Quyền và vòng đời

| Chủ thể | Quyền |
|---|---|
| Khách vãng lai | Tạo và đọc cuộc của mình trong 24 giờ từ tin cuối, gửi văn bản và sản phẩm công khai. Không đính kèm đơn hàng |
| Khách đăng nhập | Như trên, không giới hạn 24 giờ, được đính kèm đơn của chính mình |
| `support.view` | Xem danh sách chờ rút gọn, không xem nội dung |
| `support.handle` | Nhận cuộc đang chờ. Đọc, trả lời, ghi chú, đổi trạng thái, chuyển cuộc được giao cho mình |
| `support.manage` | Xem mọi cuộc, phân công, chuyển và mở lại. Muốn trả lời phải nhận phụ trách |
| Người bán, shipper | Không dùng được chat. Shop trả 403 `account-type-not-allowed` |

- Theo quy ước `PermissionNames`, `support.manage` tự bao gồm `support.view` nhưng không bao gồm `support.handle`. Người quản lý cần trả lời khách thì được cấp cả hai.
- Quyền khai báo bằng một `IPermissionProvider` của module, không cấp sẵn cho vai trò nào ngoài admin.
- Hub nhân viên từ chối API key. Hub và các controller đổi dữ liệu mang `[NoApiKeys]`.
- Kiểm tra quyền theo vai trò hiện tại trong DB, không theo claim có từ lúc kết nối.
- Thiếu xác thực trả 401, thiếu quyền trả 403, cuộc không thuộc phạm vi trả 404. Không tiết lộ qua lỗi, preview, tổng số hoặc event.

| Trạng thái | Điều kiện chuyển |
|---|---|
| Waiting (10) | Tạo cùng tin đầu tiên. Khách gửi tiếp được. Nhận thành công chuyển Active |
| Active (20) | Người phụ trách có thể chuyển Pending hoặc Resolved. Tin trả lời đầu tiên của nhân viên đặt `FirstResponseOn` đúng một lần |
| Pending (30) | Chờ khách. Tin mới của khách hoặc nhân viên chuyển Active |
| Resolved (40) | Nhân viên đóng thành Closed. Khách gửi lại chuyển Active nếu người phụ trách còn hợp lệ, ngược lại Waiting và bỏ gán |
| Closed (50) | Chỉ đọc. Khách có thể tạo cuộc mới. Người có `support.manage` mở lại thành Waiting, bỏ gán và xóa `ClosedOn` |

Chuyển người ở Active/Pending giữ nguyên trạng thái. Lưu lịch sử trong cùng transaction. Không xóa hội thoại khi xóa tài khoản.

**Nhân viên mất quyền.** Hiện không có sự kiện nào báo việc này. Thêm domain event `StaffAccessChanged` trong Core, phát từ `StaffAdminService` (khóa, xóa, đổi vai trò, đăng xuất mọi nơi) và `RoleAdminService` (đổi quyền của vai trò). Handler trong `Chat.BackOffice` trả các cuộc đang mở của người đó về Waiting và ngắt kết nối. Một tác vụ nền quét mỗi phút làm lưới an toàn.

## 04. Dữ liệu và tính nhất quán

Tên bảng có tiền tố `t_vibecommerce_chat_`. UTC `timestamptz`, khóa `bigint`, enum lưu số.

| Bảng | Cột và ràng buộc |
|---|---|
| `conversations` | Id, CustomerId, AssignedAgentId nullable, Status, Version, LastSeq mặc định 0, LastMessageOn, FirstResponseOn, ClosedOn, ClientRequestId, RequestHash, CreatedOn, LatestUpdatedOn. Unique (CustomerId, ClientRequestId) |
| `participants` | ConversationId, UserId, Kind (khách/nhân viên), JoinedOn, LeftOn, LastReadSeq mặc định 0. Unique (ConversationId, UserId) |
| `messages` | Id, ConversationId, Seq, SenderId, SenderKind, ClientMessageId, Type, Text, Context (JSON đã lọc), CreatedOn. Unique (ConversationId, Seq) và (ConversationId, SenderId, ClientMessageId) |
| `assignments` | Id, ConversationId, FromAgentId, ToAgentId, ChangedById, Reason, CreatedOn |
| `internal_notes` | Id, ConversationId, AuthorId, Text, CreatedOn. Truy vấn và DTO riêng, không tham gia seq công khai |

- FK tới hội thoại là Cascade, FK tới `users` là Restrict như mặc định của repo. Context không có FK tới sản phẩm hoặc đơn hàng, để nạp lại dữ liệu mẫu không bị chặn.
- Index (Status, LastMessageOn DESC, Id), (AssignedAgentId, Status, LastMessageOn DESC), (CustomerId, LastMessageOn DESC).
- Tạo cuộc và tin đầu trong một transaction. Cùng `clientRequestId` và cùng nội dung trả lại cùng kết quả, kể cả khi gửi đồng thời. Khác nội dung trả 409 `chat-idempotency-conflict`.
- Gửi tin trong transaction ngắn:
  1. Khóa dòng cuộc chat.
  2. Kiểm tra quyền hiện tại.
  3. Tìm bản trùng theo `ClientMessageId`, nếu có thì trả ACK gốc.
  4. Kiểm tra trạng thái, tăng `LastSeq`, thêm tin, cập nhật trạng thái và `Version`.
  5. Gọi `pg_notify` trong cùng transaction rồi commit.
- Nhận cuộc bằng UPDATE có điều kiện trạng thái Waiting, `AssignedAgentId IS NULL` và `Version`. Một người thắng, người còn lại nhận 409 `chat-already-assigned`. Chuyển người và đổi trạng thái dùng `expectedVersion`, xung đột trả 409 `chat-stale-version`.
- Đánh dấu đọc chỉ tăng, từ chối giá trị vượt `LastSeq`. Số chưa đọc đếm tin của phía bên kia sau `LastReadSeq`, không tính ghi chú. Nhân viên mới nhận được xem toàn bộ lịch sử và ghi chú.
- Nhận, chuyển, đổi trạng thái ghi `IAuditLogger` gồm ID cuộc và thay đổi. Gửi tin, đánh dấu đọc và typing không ghi audit log, controller tương ứng mang `[SkipAuditLog]`. Không ghi nội dung chat vào log.

## 05. Contract HTTP

Cả hai host dùng tiền tố `/api/chat`. Lỗi theo dạng `{ error, code }`. Câu chữ lỗi viết bằng tiếng Anh và có bản dịch.

Phía khách, FrontStoreWeb:

| Method và path | Input và kết quả |
|---|---|
| `GET summary` | Số chưa đọc và có cuộc đang mở hay không. Không tạo tài khoản guest |
| `POST conversations` | `{clientRequestId, firstMessage}` → `{conversation, message}`. 201 mới, 200 gửi lại. Tạo guest tại đây nếu chưa có |
| `GET conversations` | Cuộc của tôi. cursor, limit → `{items, nextCursor}` |
| `GET conversations/{id}` | Chi tiết, lastSeq, lastReadSeq, unreadCount, version |
| `GET conversations/{id}/messages` | beforeSeq hoặc afterSeq, limit mặc định 30, tối đa 100 → `{items, hasMore, lastSeq}` |
| `POST conversations/{id}/messages` | Cùng input và cùng service với Hub, dùng khi realtime gián đoạn |
| `POST conversations/{id}/read` | `{throughSeq}` → `{lastReadSeq}` |

Phía nhân viên, BackOfficeApi, thêm các route sau bên cạnh bốn route `conversations/{id}…` ở trên:

| Method và path | Quyền | Input và kết quả |
|---|---|---|
| `GET conversations` | `support.view` | scope=waiting, mine, all (all cần `support.manage`), status, cursor, limit. Cuộc chờ chỉ lộ ID, thời gian, trạng thái, version |
| `POST conversations/{id}/claim` | `support.handle` | `{expectedVersion}` → conversation |
| `GET agents` | `support.handle` hoặc `support.manage` | Nhân viên đang hoạt động có `support.handle`: id, displayName |
| `POST conversations/{id}/transfer` | `support.handle` (cuộc của mình) hoặc `support.manage` | `{agentId, expectedVersion, reason}` → conversation |
| `POST conversations/{id}/status` | Như trên | `{status, expectedVersion}` → conversation |
| `GET, POST conversations/{id}/notes` | `support.handle` (cuộc của mình) hoặc `support.manage` | Phân trang hoặc tạo `{text}` |

Lịch sử mặc định lấy trang mới nhất. beforeSeq lấy N tin liền trước, afterSeq lấy N tin liền sau, loại trừ mốc, luôn trả tăng dần. Không nhận hai mốc cùng lúc. Danh sách cuộc dùng cursor (`lastMessageOn`, `id`) vì đây là danh sách cuộn liên tục, không phải bảng `grid`.

Mẫu tạo cuộc từ trang sản phẩm:

~~~json
{
  "clientRequestId": "6c46f356-2153-4fe6-a284-ed54a1fe7134",
  "firstMessage": {
    "clientMessageId": "469943c6-eb79-42f7-bb8c-41c787619ec8",
    "type": "product",
    "text": "Mẫu này còn màu xanh không?",
    "referenceId": 10001
  }
}
~~~

`type` là text, product hoặc order. Văn bản thuần 1–4000 ký tự sau trim. `referenceId` bắt buộc với card. Server tự đọc dữ liệu card:

- Sản phẩm: `IsPublished`, chưa xóa. Biến thể ẩn thì dùng sản phẩm cha. Lưu tên, ảnh, slug.
- Đơn hàng: đơn cấp cao nhất của chính khách đó. Lưu mã và trạng thái.

Không nhận giá, người gửi hoặc vai trò do client khai. Trả 400 cho input sai, 409 cho chuyển trạng thái sai, 429 khi bị giới hạn.

## 06. SignalR và đồng bộ

~~~text
Trình duyệt khách ── /api/chat/hub ── FrontStoreWeb ──┐
                                                      ├── PostgreSQL (dữ liệu + NOTIFY vibe_chat)
Trình duyệt nhân viên ── /api/chat/hub ── BackOfficeApi ┘
~~~

- Mỗi Hub dùng cơ chế đăng nhập sẵn có của host. Khách vãng lai được nhận diện bằng cookie `VibeUserGuid` lúc bắt tay. Cookie không đặt được qua WebSocket, nên guest phải được tạo bằng `POST conversations` trước khi mở kết nối.
- Hub kiểm tra Origin: chỉ nhận chính tên miền của host hoặc `FrontStore:BaseUrl`, `BackOffice:BaseUrl`.
- Payload của NOTIFY chỉ có loại sự kiện, ID cuộc, seq hoặc version. Không có nội dung, vì payload giới hạn 8.000 byte. NOTIFY trong transaction chỉ được gửi khi commit, nên rollback không phát gì.
- Mỗi host có một listener riêng theo khuôn mẫu `ChangeNotificationListener`. Nhận tín hiệu thì đọc tin từ DB, lấy người nhận hợp lệ **tại thời điểm đó** (khách sở hữu, nhân viên đang phụ trách, quản lý đang mở cuộc) rồi gửi tới kết nối của họ trong host. Không dùng SignalR Group làm quyền.
- Listener mất kết nối DB thì tự nối lại và báo client đồng bộ lại.

| Client gọi | Kết quả |
|---|---|
| JoinConversation(conversationId) | Kiểm tra quyền, đăng ký kết nối, trả lastSeq và version |
| LeaveConversation(conversationId) | Bỏ đăng ký, gọi lại an toàn |
| SendMessage(conversationId, input) | ACK MessageDto sau commit |
| MarkRead(conversationId, throughSeq) | ACK lastReadSeq |
| Typing(conversationId, isTyping) | NOTIFY tới bên kia, tự tắt sau 5 giây, không ghi DB |

MessageDto gồm id, conversationId, seq, clientMessageId, senderKind, senderDisplayName, isMine, type, text, context, createdOn. `isMine` tính riêng cho từng người nhận. Khách chỉ thấy tên hiển thị của nhân viên, không thấy ID hoặc email.

| Event | Payload và nơi nhận |
|---|---|
| MessageReceived | MessageDto tới kết nối được phép, kể cả tab khác của người gửi |
| ConversationChanged | `{conversationId, version}` để làm mới. Cuộc chờ chỉ gửi tín hiệu làm mới cho người có `support.view` |
| ReadAdvanced | `{conversationId, readerKind, throughSeq}` tới các bên hợp lệ |
| TypingChanged | `{conversationId, isTyping}` tới bên kia |
| AccessRevoked | `{conversationId}` tới người bị gỡ. UI xóa cache và đóng panel |
| ResyncRequested | Không có dữ liệu. Client tải bù |

- Mất mạng sau commit không biến tin đã lưu thành thất bại. Gửi lại với cùng `clientMessageId`, hợp nhất ACK và event theo id. UI phân biệt đang gửi, đã lưu, đã đọc, lỗi.
- Khi mở và khi kết nối lại: join trước, giữ event trong lúc tải bù, gọi afterSeq từ seq liên tục cuối cùng đến hết trang, hợp nhất theo id và sắp theo seq. Có khoảng trống thì tải bù. Đồng bộ thêm khi tab quay lại và mỗi 30 giây khi cuộc chat mở.
- Dùng `VibeJson.ConfigureWeb` cho JSON của Hub để giống API.

## 07. Giao diện

**Shop Razor**

- Một view component dùng chung cho cả bốn theme, gọi trong `_Layout` của từng theme, viết bằng lớp `ui-*` và Alpine.js. Không hiện trong portal người bán, shipper. CSS của bốn theme phải build lại và commit, CI kiểm tra điều này.
- `@microsoft/signalr` thêm vào `package.json` của Core.FrontStoreWeb và chép vào `wwwroot/vendor`, chỉ tải khi khách mở chat hoặc có cuộc đang mở.
- Nút chat nổi có số chưa đọc, không che nút mua hàng. Desktop mở panel, mobile mở toàn màn hình, hỗ trợ bàn phím, focus và aria-live. Chỉ tạo guest khi khách gửi tin đầu tiên.
- Lịch sử của tôi, cuộc mới, tải thêm khi cuộn lên và giữ vị trí. Đang đọc tin cũ thì hiện nút tin mới. Chỉ đánh dấu đọc khi tab đang hiển thị và tin đã vào vùng nhìn.
- Nút hỏi về sản phẩm ở `ProductDetail.cshtml` của bốn theme, hỏi về đơn ở trang chi tiết đơn. Cả hai mở ô soạn với card có thể bỏ. Enter gửi, Shift+Enter xuống dòng, không gửi khi IME đang soạn. Tin lỗi có nút gửi lại giữ nguyên ID.
- Đăng nhập hoặc đăng xuất thì đóng kết nối và xóa cache. P0 không gắn lịch sử guest vào tài khoản, dù giỏ hàng vẫn được gộp như hiện nay.

**BackOffice**

- Menu mới "CSKH > Hội thoại" trong `NAV`, trang `/conversations`. Ba vùng gồm inbox, chat và thông tin khách. Màn hình hẹp chuyển giữa danh sách và chi tiết. Đây là trang riêng, ngoại lệ với quy tắc mở chi tiết bằng dialog, vì nhân viên phải thấy inbox trong lúc chat.
- Nút nhận, chuyển, chờ phản hồi, giải quyết, đóng và mở lại bám sát state machine. Gặp 409 thì tải lại và thông báo. Chế độ ghi chú có nền, nhãn, nút gửi và endpoint riêng. Draft tách theo cuộc và theo chế độ.
- Có trạng thái loading, rỗng, lỗi, mất kết nối, quyền bị thu hồi. Hồ sơ khách chỉ hiện khi có `customers.view`, đơn hàng khi có `orders.view`.
- Chuông: loại mới `new-conversation`, quyền `support.view`, báo khi có cuộc chờ mới.
- Vite thêm `ws: true` cho proxy `^/api/`. Caddy không cần sửa.

Chuỗi mới có bản dịch: `src/BackOfficeWeb/src/locales/{vi,ja,ko}.json` cho admin, `Module.Localization/Resources/{vi-VN,ja-JP,ko-KR}.json` cho shop.

## 08. An toàn và vận hành

- Hub thực hiện đủ các kiểm tra mà MVC filter đang làm: loại tài khoản, bắt buộc xác thực hai bước của nhân viên khi cửa hàng bật, từ chối API key, Origin, `Chat.Enabled`.
- REST của nhân viên và khách đăng nhập được filter antiforgery hiện có bảo vệ. Filter này bỏ qua khách vãng lai, nên với họ dựa vào cookie SameSite=Strict và kiểm tra Origin. Cookie `VibeUserGuid` hiện thiếu cờ `Secure`, bổ sung khi chạy HTTPS.
- `VibeUserGuid` là giá trị gốc lưu trong DB, không băm. Đổi cách lưu sẽ ảnh hưởng giỏ hàng nên nằm ngoài P0. Giới hạn 24 giờ ở C3 giảm rủi ro trên máy dùng chung.
- Giới hạn tốc độ nằm trong service, dùng chung cho REST và Hub: 30 tin/phút/người, 5 cuộc mới/phút/IP, typing tối đa 1 lần/giây/cuộc/người. FrontStoreWeb hiện chưa có middleware giới hạn tốc độ.
- Encode nội dung khi hiển thị. Không lộ stack trace.

Cài đặt trong DB, trang "Hệ thống > Cài đặt", có hiệu lực ngay ở các host:

| Khóa | Mặc định |
|---|---|
| `Chat.Enabled` | false. Khi tắt: ẩn UI, chặn API, Hub từ chối và đóng kết nối đang mở |
| `Chat.GuestHistoryHours` | 24 |
| `Chat.MessagesPerMinute` | 30 |
| `Chat.NewConversationsPerMinute` | 5 |

- Inbox hiện số cuộc chờ và thời gian chờ lâu nhất. Xuất metric ở P1, vì repo chưa có hạ tầng metric. Lỗi phát event được ghi log kèm metadata, không kèm nội dung.
- Mỗi host chat giữ thêm một kết nối PostgreSQL cho LISTEN.
- Phát hành: migration, deploy bốn host, deploy admin, rồi bật `Chat.Enabled`. Rollback bằng cách tắt cờ. Không xóa bảng chứa lịch sử thật.

## 09. Bộ kiểm thử nghiệm thu P0

- **Service và race test** trong `test/VibeCommerce.IntegrationTests`, PostgreSQL thật bằng Testcontainers, hai DbContext độc lập.
- **Test liên host và trình duyệt** trong project mới `test/VibeCommerce.EndToEndTests` dùng Playwright (C6). `GlobalConfiguration` là static nên không chạy được hai host trong một tiến trình test. Project này khởi động FrontStoreWeb và BackOfficeApi thành hai tiến trình thật trên một DB tạm. Chạy ở job CI riêng, không nằm trong `dotnet test VibeCommerce.sln`.

| ID | Tình huống | Kết quả bắt buộc |
|---|---|---|
| T01 | Migrate DB sạch và DB có dữ liệu mẫu, nạp lại dữ liệu mẫu | Schema hợp lệ, dữ liệu cũ còn nguyên, nạp lại không bị FK chặn |
| T02 | Guest tạo chat, reload, quá 24 giờ | Cùng guest thấy lịch sử, guest khác và cuộc quá hạn bị từ chối |
| T03 | Gửi tạo cuộc hai lần đồng thời cùng khóa | Một cuộc, một tin, cùng ID. Đổi nội dung trả 409 |
| T04 | Hai nhân viên nhận cùng version | Một thành công, một 409, một assignment |
| T05 | Gửi cùng tin qua REST và Hub, mất ACK rồi gửi lại | Một dòng DB, một bong bóng, cùng seq |
| T06 | Hai bên gửi 50 tin đồng thời | Đủ 50 seq liên tục, không trùng, rollback không tạo lỗ |
| T07 | Mất mạng qua hơn một trang tin và kết nối lại | Không thiếu, không lặp. Event tới giữa lúc tải vẫn đúng thứ tự |
| T08 | Chuyển nhân viên khi người cũ mở hai tab | Cả hai tab mất quyền. Người cũ không nhận tin sau chuyển, REST và Hub đều chặn |
| T09 | Khách khác, người bán, shipper, nhân viên thiếu quyền, API key thử đọc, join, gửi, typing, đánh dấu đọc | Bị chặn cả ở REST và Hub, không lộ nội dung hoặc metadata |
| T10 | Nhân viên viết ghi chú rồi đổi cuộc | Không lộ trong API khách, event, preview, số chưa đọc hoặc draft |
| T11 | Guest gửi đơn hàng, khách gửi đơn người khác, sửa dữ liệu card | Từ chối truy cập sai, dữ liệu card do server quyết định |
| T12 | Đánh dấu đọc đến 10 rồi tab cũ gửi 7, sau đó gửi seq vượt trần | Giữ 10, từ chối giá trị vượt trần, số chưa đọc đúng cả hai tab |
| T13 | Pending, Resolved, Closed nhận tin mới | Hai ca đầu theo bảng chuyển trạng thái, Closed từ chối. Mở lại đúng quyền |
| T14 | Lỗi DB trước commit, ngắt kết nối LISTEN sau commit | Ca đầu không phát event. Ca sau tin vẫn đọc được qua REST, UI tự phục hồi |
| T15 | XSS dạng văn bản, vượt giới hạn, Origin lạ | Không thực thi HTML, chặn đúng, log không lộ bí mật |
| T16 | Trình duyệt: shop và BackOffice, desktop và mobile, bốn theme | Hỏi sản phẩm, nhận, trả lời, đã đọc, chuyển, đóng. Kiểm tra giao diện và bản dịch |
| T17 | Tắt tính năng và chạy regression | Widget biến mất, API chat không hoạt động, kết nối đang mở bị đóng, checkout và đăng nhập vẫn chạy |
| T18 | Khóa, xóa, gỡ vai trò của nhân viên đang chat; bắt buộc 2FA khi nhân viên chưa bật | Ngừng nhận nội dung ngay, cuộc đang mở trở về Waiting |
| T19 | Tin gửi ở FrontStoreWeb và trả lời ở BackOfficeApi | Cả hai bên nhận qua realtime, không cần tải lại |

## 10. Thứ tự thực hiện và bàn giao

1. Chạy baseline build và test, ghi lỗi có sẵn.
2. Module Core, migration, quyền và các ca chạy ở tầng service T01–T06. Ưu tiên một luồng xuyên suốt: guest → inbox → nhận → trả lời.
3. NOTIFY, listener, hai Hub, REST và các ca mất mạng, phân quyền, chuyển giao.
4. Widget trên bốn theme, trang Hội thoại trong admin, bản dịch, cờ tính năng.
5. Project Playwright và các ca còn lại. Chạy build, toàn bộ test, `npm run check:i18n`, build theme. Kiểm tra diff, bỏ thay đổi không liên quan.
6. Tài liệu: `docs/guide/index.html` (tiếng Việt và tiếng Anh), CLAUDE.md, `README.md` của module nếu có, `node scripts/export-openapi.mjs`. Hub không có trong OpenAPI nên mô tả event trong hướng dẫn. Không thêm hướng dẫn `.md` mới.

Mỗi API mới có `/// <summary>` và `[ProducesResponseType<T>]`. Kết quả T01–T19 ghi theo Pass / Fail / Chưa chạy, kèm lệnh thực tế. Nêu rõ blocker, không báo pass cho ca chưa chạy.

**Điều kiện hoàn thành P0.** Luồng chat hoạt động với dữ liệu thật trên DB test, không còn mock trên đường chạy chính, build thành công và các tiêu chí P0 được kiểm chứng. Bàn giao danh sách file đã sửa, migration, cấu hình mới, thay đổi so với SPEC và phần chưa xác minh. Không tự deploy.

## 11. Tài liệu tham chiếu

- [SignalR JavaScript client](https://learn.microsoft.com/aspnet/core/signalr/javascript-client)
- [SignalR authentication and authorization](https://learn.microsoft.com/aspnet/core/signalr/authn-and-authz)
- [SignalR hosting and scaling](https://learn.microsoft.com/aspnet/core/signalr/scale)
- [PostgreSQL NOTIFY](https://www.postgresql.org/docs/current/sql-notify.html)
- [PostgreSQL row locks](https://www.postgresql.org/docs/current/explicit-locking.html)
- [EF Core transactions](https://learn.microsoft.com/ef/core/saving/transactions)
