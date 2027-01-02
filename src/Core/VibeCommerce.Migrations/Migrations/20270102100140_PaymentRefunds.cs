using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace VibeCommerce.Migrations.Migrations;

/// <inheritdoc />
public partial class _20270102100140_PaymentRefunds : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "t_vibecommerce_payments_payment_refunds",
            columns: table => new
            {
                Id = table.Column<long>(type: "bigint", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                OrderId = table.Column<long>(type: "bigint", nullable: false),
                PaymentId = table.Column<long>(type: "bigint", nullable: true),
                Amount = table.Column<decimal>(type: "numeric", nullable: false),
                Reason = table.Column<string>(type: "character varying(50)", maxLength: 50, nullable: true),
                Note = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: true),
                Status = table.Column<int>(type: "integer", nullable: false),
                IsManual = table.Column<bool>(type: "boolean", nullable: false),
                PaymentMethod = table.Column<string>(type: "character varying(450)", maxLength: 450, nullable: true),
                RequestKey = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                GatewayAmount = table.Column<string>(type: "character varying(50)", maxLength: 50, nullable: true),
                GatewayCurrency = table.Column<string>(type: "character varying(3)", maxLength: 3, nullable: true),
                GatewayRefundId = table.Column<string>(type: "character varying(450)", maxLength: 450, nullable: true),
                Message = table.Column<string>(type: "text", nullable: true),
                SetsOrderRefunded = table.Column<bool>(type: "boolean", nullable: false),
                CreatedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                CreatedById = table.Column<long>(type: "bigint", nullable: false),
                CompletedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_t_vibecommerce_payments_payment_refunds", x => x.Id);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_payments_payment_refunds_t_vibecommerce_core~",
                    column: x => x.CreatedById,
                    principalTable: "t_vibecommerce_core_users",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_payments_payment_refunds_t_vibecommerce_orde~",
                    column: x => x.OrderId,
                    principalTable: "t_vibecommerce_orders_orders",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_payments_payment_refunds_t_vibecommerce_paym~",
                    column: x => x.PaymentId,
                    principalTable: "t_vibecommerce_payments_payments",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_payments_payment_refunds_CreatedById",
            table: "t_vibecommerce_payments_payment_refunds",
            column: "CreatedById");

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_payments_payment_refunds_OrderId",
            table: "t_vibecommerce_payments_payment_refunds",
            column: "OrderId");

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_payments_payment_refunds_PaymentId",
            table: "t_vibecommerce_payments_payment_refunds",
            column: "PaymentId");

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_payments_payment_refunds_RequestKey",
            table: "t_vibecommerce_payments_payment_refunds",
            column: "RequestKey",
            unique: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "t_vibecommerce_payments_payment_refunds");
    }
}
