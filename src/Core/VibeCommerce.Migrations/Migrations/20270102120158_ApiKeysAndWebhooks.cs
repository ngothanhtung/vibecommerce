using System;
using System.Collections.Generic;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace VibeCommerce.Migrations.Migrations;

/// <inheritdoc />
public partial class _20270102120158_ApiKeysAndWebhooks : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "t_vibecommerce_core_api_keys",
            columns: table => new
            {
                Id = table.Column<long>(type: "bigint", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                Name = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                Start = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                Hash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                UserId = table.Column<long>(type: "bigint", nullable: false),
                Permissions = table.Column<List<string>>(type: "text[]", nullable: true),
                ExpiresOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                CreatedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                LastUsedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                LastUsedIp = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_t_vibecommerce_core_api_keys", x => x.Id);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_core_api_keys_t_vibecommerce_core_users_User~",
                    column: x => x.UserId,
                    principalTable: "t_vibecommerce_core_users",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "t_vibecommerce_core_webhooks",
            columns: table => new
            {
                Id = table.Column<long>(type: "bigint", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                Name = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                Url = table.Column<string>(type: "character varying(2048)", maxLength: 2048, nullable: false),
                Secret = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                Events = table.Column<List<string>>(type: "text[]", nullable: true),
                IsActive = table.Column<bool>(type: "boolean", nullable: false),
                CreatedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_t_vibecommerce_core_webhooks", x => x.Id);
            });

        migrationBuilder.CreateTable(
            name: "t_vibecommerce_core_webhook_deliveries",
            columns: table => new
            {
                Id = table.Column<long>(type: "bigint", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                WebhookId = table.Column<long>(type: "bigint", nullable: false),
                EventId = table.Column<Guid>(type: "uuid", nullable: false),
                Event = table.Column<string>(type: "character varying(50)", maxLength: 50, nullable: false),
                Payload = table.Column<string>(type: "text", nullable: false),
                Status = table.Column<int>(type: "integer", nullable: false),
                Attempts = table.Column<int>(type: "integer", nullable: false),
                CreatedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                NextAttemptOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                LastAttemptOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                ResponseStatus = table.Column<int>(type: "integer", nullable: true),
                Error = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_t_vibecommerce_core_webhook_deliveries", x => x.Id);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_core_webhook_deliveries_t_vibecommerce_core_~",
                    column: x => x.WebhookId,
                    principalTable: "t_vibecommerce_core_webhooks",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_core_api_keys_Hash",
            table: "t_vibecommerce_core_api_keys",
            column: "Hash",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_core_api_keys_UserId",
            table: "t_vibecommerce_core_api_keys",
            column: "UserId");

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_core_webhook_deliveries_Status_NextAttemptOn",
            table: "t_vibecommerce_core_webhook_deliveries",
            columns: new[] { "Status", "NextAttemptOn" });

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_core_webhook_deliveries_WebhookId_CreatedOn",
            table: "t_vibecommerce_core_webhook_deliveries",
            columns: new[] { "WebhookId", "CreatedOn" });
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "t_vibecommerce_core_api_keys");

        migrationBuilder.DropTable(
            name: "t_vibecommerce_core_webhook_deliveries");

        migrationBuilder.DropTable(
            name: "t_vibecommerce_core_webhooks");
    }
}
