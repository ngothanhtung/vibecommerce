using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace VibeCommerce.Migrations.Migrations;

/// <inheritdoc />
public partial class _20270102111512_StaffNotificationsAndDraftOrders : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "t_vibecommerce_core_staff_notification_states",
            columns: table => new
            {
                Id = table.Column<long>(type: "bigint", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                UserId = table.Column<long>(type: "bigint", nullable: false),
                LastSeenId = table.Column<long>(type: "bigint", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_t_vibecommerce_core_staff_notification_states", x => x.Id);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_core_staff_notification_states_t_vibecommerc~",
                    column: x => x.UserId,
                    principalTable: "t_vibecommerce_core_users",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "t_vibecommerce_core_staff_notifications",
            columns: table => new
            {
                Id = table.Column<long>(type: "bigint", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                Kind = table.Column<string>(type: "character varying(50)", maxLength: 50, nullable: false),
                EntityId = table.Column<long>(type: "bigint", nullable: false),
                Data = table.Column<string>(type: "text", nullable: true),
                CreatedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_t_vibecommerce_core_staff_notifications", x => x.Id);
            });

        migrationBuilder.CreateTable(
            name: "t_vibecommerce_orders_draft_orders",
            columns: table => new
            {
                Id = table.Column<long>(type: "bigint", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                CustomerId = table.Column<long>(type: "bigint", nullable: true),
                Data = table.Column<string>(type: "text", nullable: false),
                ItemCount = table.Column<int>(type: "integer", nullable: false),
                EstimatedTotal = table.Column<decimal>(type: "numeric", nullable: false),
                Note = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: true),
                CreatedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                CreatedById = table.Column<long>(type: "bigint", nullable: false),
                LatestUpdatedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                CompletedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                OrderId = table.Column<long>(type: "bigint", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_t_vibecommerce_orders_draft_orders", x => x.Id);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_orders_draft_orders_t_vibecommerce_core_user~",
                    column: x => x.CreatedById,
                    principalTable: "t_vibecommerce_core_users",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_orders_draft_orders_t_vibecommerce_core_use~1",
                    column: x => x.CustomerId,
                    principalTable: "t_vibecommerce_core_users",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_orders_draft_orders_t_vibecommerce_orders_or~",
                    column: x => x.OrderId,
                    principalTable: "t_vibecommerce_orders_orders",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.SetNull);
            });

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_core_staff_notification_states_UserId",
            table: "t_vibecommerce_core_staff_notification_states",
            column: "UserId",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_core_staff_notifications_CreatedOn",
            table: "t_vibecommerce_core_staff_notifications",
            column: "CreatedOn");

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_core_staff_notifications_Kind_EntityId",
            table: "t_vibecommerce_core_staff_notifications",
            columns: new[] { "Kind", "EntityId" });

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_orders_draft_orders_CompletedOn",
            table: "t_vibecommerce_orders_draft_orders",
            column: "CompletedOn");

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_orders_draft_orders_CreatedById",
            table: "t_vibecommerce_orders_draft_orders",
            column: "CreatedById");

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_orders_draft_orders_CustomerId",
            table: "t_vibecommerce_orders_draft_orders",
            column: "CustomerId");

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_orders_draft_orders_OrderId",
            table: "t_vibecommerce_orders_draft_orders",
            column: "OrderId");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "t_vibecommerce_core_staff_notification_states");

        migrationBuilder.DropTable(
            name: "t_vibecommerce_core_staff_notifications");

        migrationBuilder.DropTable(
            name: "t_vibecommerce_orders_draft_orders");
    }
}
