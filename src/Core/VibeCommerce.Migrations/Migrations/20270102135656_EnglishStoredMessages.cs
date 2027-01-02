using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VibeCommerce.Migrations.Migrations;

/// <summary>
/// The admin app translates these saved texts by looking them up; they used to be written in Vietnamese and are now
/// written in English, so the rows from before are brought over.
/// </summary>
public partial class _20270102135656_EnglishStoredMessages : Migration
{
    private const string AuditLogs = "t_vibecommerce_core_audit_logs";
    private const string Refunds = "t_vibecommerce_payments_payment_refunds";

    private static readonly (string Table, string Column, string Vietnamese, string English)[] Texts =
    [
        (AuditLogs, "Description", "Email không tồn tại", "Unknown email"),
        (AuditLogs, "Description", "Sai mật khẩu", "Wrong password"),
        (AuditLogs, "Description", "Mật khẩu", "Password"),
        (AuditLogs, "Description", "Mật khẩu + mã khôi phục", "Password + recovery code"),
        (AuditLogs, "Description", "Mật khẩu + xác thực hai bước", "Password + two-step code"),
        (AuditLogs, "Description", "Mã khôi phục sai", "Wrong recovery code"),
        (AuditLogs, "Description", "Mã xác thực sai", "Wrong authentication code"),
        (AuditLogs, "Description", "Mật khẩu mặc định, bị từ chối", "Default password, refused"),
        (AuditLogs, "Description", "Tài khoản không được đăng nhập trang quản trị", "Account may not sign in to the back office"),
        (Refunds, "Message", "Cổng thanh toán không nhận được yêu cầu hoàn này.", "The payment gateway never received this refund request."),
        (Refunds, "Message", "Cổng thanh toán chưa thấy yêu cầu này. Hãy kiểm tra lại sau 10 phút.", "The payment gateway does not know this request yet. Check again in 10 minutes."),
        (Refunds, "Message", "Xem giao dịch trên MoMo Business rồi xác nhận kết quả tại đây.", "Look up the transaction in MoMo Business, then confirm the result here."),
        (Refunds, "Message", "PayPal từ chối Client ID / Client secret hoặc không trả lời.", "PayPal refused the client ID / client secret or did not answer.")
    ];

    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        foreach (var (table, column, vietnamese, english) in Texts)
        {
            migrationBuilder.Sql($"""UPDATE {table} SET "{column}" = '{english}' WHERE "{column}" = '{vietnamese}';""");
        }
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        foreach (var (table, column, vietnamese, english) in Texts)
        {
            migrationBuilder.Sql($"""UPDATE {table} SET "{column}" = '{vietnamese}' WHERE "{column}" = '{english}';""");
        }
    }
}
