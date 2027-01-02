using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace VibeCommerce.Migrations.Migrations;

/// <inheritdoc />
public partial class _20270102192508_LiveChat : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "t_vibecommerce_chat_conversations",
            columns: table => new
            {
                Id = table.Column<long>(type: "bigint", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                CustomerId = table.Column<long>(type: "bigint", nullable: false),
                AssignedAgentId = table.Column<long>(type: "bigint", nullable: true),
                Status = table.Column<int>(type: "integer", nullable: false),
                Version = table.Column<long>(type: "bigint", nullable: false),
                LastSeq = table.Column<long>(type: "bigint", nullable: false),
                LastMessageOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                FirstResponseOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                ClosedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                ClientRequestId = table.Column<Guid>(type: "uuid", nullable: false),
                RequestHash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                CreatedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                LatestUpdatedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_t_vibecommerce_chat_conversations", x => x.Id);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_chat_conversations_t_vibecommerce_core_users~",
                    column: x => x.AssignedAgentId,
                    principalTable: "t_vibecommerce_core_users",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_chat_conversations_t_vibecommerce_core_user~1",
                    column: x => x.CustomerId,
                    principalTable: "t_vibecommerce_core_users",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "t_vibecommerce_chat_assignments",
            columns: table => new
            {
                Id = table.Column<long>(type: "bigint", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                ConversationId = table.Column<long>(type: "bigint", nullable: false),
                FromAgentId = table.Column<long>(type: "bigint", nullable: true),
                ToAgentId = table.Column<long>(type: "bigint", nullable: true),
                ChangedById = table.Column<long>(type: "bigint", nullable: true),
                Reason = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                CreatedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_t_vibecommerce_chat_assignments", x => x.Id);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_chat_assignments_t_vibecommerce_chat_convers~",
                    column: x => x.ConversationId,
                    principalTable: "t_vibecommerce_chat_conversations",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_chat_assignments_t_vibecommerce_core_users_C~",
                    column: x => x.ChangedById,
                    principalTable: "t_vibecommerce_core_users",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_chat_assignments_t_vibecommerce_core_users_F~",
                    column: x => x.FromAgentId,
                    principalTable: "t_vibecommerce_core_users",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_chat_assignments_t_vibecommerce_core_users_T~",
                    column: x => x.ToAgentId,
                    principalTable: "t_vibecommerce_core_users",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "t_vibecommerce_chat_internal_notes",
            columns: table => new
            {
                Id = table.Column<long>(type: "bigint", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                ConversationId = table.Column<long>(type: "bigint", nullable: false),
                AuthorId = table.Column<long>(type: "bigint", nullable: false),
                Text = table.Column<string>(type: "character varying(4000)", maxLength: 4000, nullable: false),
                CreatedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_t_vibecommerce_chat_internal_notes", x => x.Id);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_chat_internal_notes_t_vibecommerce_chat_conv~",
                    column: x => x.ConversationId,
                    principalTable: "t_vibecommerce_chat_conversations",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_chat_internal_notes_t_vibecommerce_core_user~",
                    column: x => x.AuthorId,
                    principalTable: "t_vibecommerce_core_users",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "t_vibecommerce_chat_messages",
            columns: table => new
            {
                Id = table.Column<long>(type: "bigint", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                ConversationId = table.Column<long>(type: "bigint", nullable: false),
                Seq = table.Column<long>(type: "bigint", nullable: false),
                SenderId = table.Column<long>(type: "bigint", nullable: false),
                SenderKind = table.Column<int>(type: "integer", nullable: false),
                ClientMessageId = table.Column<Guid>(type: "uuid", nullable: false),
                Type = table.Column<int>(type: "integer", nullable: false),
                Text = table.Column<string>(type: "character varying(4000)", maxLength: 4000, nullable: false),
                Context = table.Column<string>(type: "text", nullable: true),
                CreatedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_t_vibecommerce_chat_messages", x => x.Id);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_chat_messages_t_vibecommerce_chat_conversati~",
                    column: x => x.ConversationId,
                    principalTable: "t_vibecommerce_chat_conversations",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_chat_messages_t_vibecommerce_core_users_Send~",
                    column: x => x.SenderId,
                    principalTable: "t_vibecommerce_core_users",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "t_vibecommerce_chat_participants",
            columns: table => new
            {
                Id = table.Column<long>(type: "bigint", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                ConversationId = table.Column<long>(type: "bigint", nullable: false),
                UserId = table.Column<long>(type: "bigint", nullable: false),
                Kind = table.Column<int>(type: "integer", nullable: false),
                JoinedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                LeftOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                LastReadSeq = table.Column<long>(type: "bigint", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_t_vibecommerce_chat_participants", x => x.Id);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_chat_participants_t_vibecommerce_chat_conver~",
                    column: x => x.ConversationId,
                    principalTable: "t_vibecommerce_chat_conversations",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_chat_participants_t_vibecommerce_core_users_~",
                    column: x => x.UserId,
                    principalTable: "t_vibecommerce_core_users",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.InsertData(
            table: "t_vibecommerce_core_app_settings",
            columns: new[] { "Id", "IsVisibleInCommonSettingPage", "Module", "Value" },
            values: new object[,]
            {
                { "Chat.Enabled", true, "Chat", "false" },
                { "Chat.GuestHistoryHours", true, "Chat", "24" },
                { "Chat.MessagesPerMinute", true, "Chat", "30" },
                { "Chat.NewConversationsPerMinute", true, "Chat", "5" }
            });

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_chat_assignments_ChangedById",
            table: "t_vibecommerce_chat_assignments",
            column: "ChangedById");

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_chat_assignments_ConversationId",
            table: "t_vibecommerce_chat_assignments",
            column: "ConversationId");

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_chat_assignments_FromAgentId",
            table: "t_vibecommerce_chat_assignments",
            column: "FromAgentId");

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_chat_assignments_ToAgentId",
            table: "t_vibecommerce_chat_assignments",
            column: "ToAgentId");

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_chat_conversations_AssignedAgentId_Status_La~",
            table: "t_vibecommerce_chat_conversations",
            columns: new[] { "AssignedAgentId", "Status", "LastMessageOn" },
            descending: new[] { false, false, true });

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_chat_conversations_CustomerId_ClientRequestId",
            table: "t_vibecommerce_chat_conversations",
            columns: new[] { "CustomerId", "ClientRequestId" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_chat_conversations_CustomerId_LastMessageOn",
            table: "t_vibecommerce_chat_conversations",
            columns: new[] { "CustomerId", "LastMessageOn" },
            descending: new[] { false, true });

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_chat_conversations_Status_LastMessageOn_Id",
            table: "t_vibecommerce_chat_conversations",
            columns: new[] { "Status", "LastMessageOn", "Id" },
            descending: new[] { false, true, false });

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_chat_internal_notes_AuthorId",
            table: "t_vibecommerce_chat_internal_notes",
            column: "AuthorId");

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_chat_internal_notes_ConversationId",
            table: "t_vibecommerce_chat_internal_notes",
            column: "ConversationId");

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_chat_messages_ConversationId_SenderId_Client~",
            table: "t_vibecommerce_chat_messages",
            columns: new[] { "ConversationId", "SenderId", "ClientMessageId" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_chat_messages_ConversationId_Seq",
            table: "t_vibecommerce_chat_messages",
            columns: new[] { "ConversationId", "Seq" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_chat_messages_SenderId",
            table: "t_vibecommerce_chat_messages",
            column: "SenderId");

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_chat_participants_ConversationId_UserId",
            table: "t_vibecommerce_chat_participants",
            columns: new[] { "ConversationId", "UserId" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_chat_participants_UserId",
            table: "t_vibecommerce_chat_participants",
            column: "UserId");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "t_vibecommerce_chat_assignments");

        migrationBuilder.DropTable(
            name: "t_vibecommerce_chat_internal_notes");

        migrationBuilder.DropTable(
            name: "t_vibecommerce_chat_messages");

        migrationBuilder.DropTable(
            name: "t_vibecommerce_chat_participants");

        migrationBuilder.DropTable(
            name: "t_vibecommerce_chat_conversations");

        migrationBuilder.DeleteData(
            table: "t_vibecommerce_core_app_settings",
            keyColumn: "Id",
            keyValue: "Chat.Enabled");

        migrationBuilder.DeleteData(
            table: "t_vibecommerce_core_app_settings",
            keyColumn: "Id",
            keyValue: "Chat.GuestHistoryHours");

        migrationBuilder.DeleteData(
            table: "t_vibecommerce_core_app_settings",
            keyColumn: "Id",
            keyValue: "Chat.MessagesPerMinute");

        migrationBuilder.DeleteData(
            table: "t_vibecommerce_core_app_settings",
            keyColumn: "Id",
            keyValue: "Chat.NewConversationsPerMinute");
    }
}
