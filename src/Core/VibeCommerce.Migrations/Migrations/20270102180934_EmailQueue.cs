using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace VibeCommerce.Migrations.Migrations;

/// <inheritdoc />
public partial class _20270102180934_EmailQueue : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "t_vibecommerce_core_email_jobs",
            columns: table => new
            {
                Id = table.Column<long>(type: "bigint", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                IdempotencyKey = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                ParentId = table.Column<long>(type: "bigint", nullable: true),
                Type = table.Column<string>(type: "character varying(50)", maxLength: 50, nullable: false),
                TemplateVersion = table.Column<int>(type: "integer", nullable: false),
                BusinessType = table.Column<string>(type: "character varying(50)", maxLength: 50, nullable: true),
                BusinessId = table.Column<long>(type: "bigint", nullable: true),
                Lane = table.Column<int>(type: "integer", nullable: false),
                Priority = table.Column<int>(type: "integer", nullable: false),
                RecipientUserId = table.Column<long>(type: "bigint", nullable: true),
                RecipientEmail = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                Locale = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                Payload = table.Column<string>(type: "text", nullable: true),
                Status = table.Column<int>(type: "integer", nullable: false),
                AttemptCount = table.Column<int>(type: "integer", nullable: false),
                MaxAttempts = table.Column<int>(type: "integer", nullable: false),
                AvailableOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                ExpiresOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                LeaseToken = table.Column<Guid>(type: "uuid", nullable: true),
                LeaseUntil = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                WorkerId = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                Provider = table.Column<string>(type: "character varying(50)", maxLength: 50, nullable: true),
                ProviderMessageId = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                LastErrorCode = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                CorrelationId = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                CreatedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                LatestUpdatedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                AcceptedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_t_vibecommerce_core_email_jobs", x => x.Id);
                table.CheckConstraint("CK_email_jobs_attempts", "\"AttemptCount\" >= 0 AND \"MaxAttempts\" >= 1 AND \"AttemptCount\" <= \"MaxAttempts\"");
                table.CheckConstraint("CK_email_jobs_lease", "(\"LeaseToken\" IS NULL) = (\"LeaseUntil\" IS NULL) AND (\"LeaseToken\" IS NULL) = (\"WorkerId\" IS NULL)");
                table.ForeignKey(
                    name: "FK_t_vibecommerce_core_email_jobs_t_vibecommerce_core_email_jo~",
                    column: x => x.ParentId,
                    principalTable: "t_vibecommerce_core_email_jobs",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.SetNull);
            });

        migrationBuilder.CreateTable(
            name: "t_vibecommerce_core_email_attempts",
            columns: table => new
            {
                Id = table.Column<long>(type: "bigint", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                JobId = table.Column<long>(type: "bigint", nullable: false),
                AttemptNo = table.Column<int>(type: "integer", nullable: false),
                WorkerId = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                Provider = table.Column<string>(type: "character varying(50)", maxLength: 50, nullable: true),
                StartedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                FinishedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                Outcome = table.Column<int>(type: "integer", nullable: false),
                ProviderMessageId = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                ErrorCode = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                SafeDetail = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                DurationMs = table.Column<int>(type: "integer", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_t_vibecommerce_core_email_attempts", x => x.Id);
                table.CheckConstraint("CK_email_attempts_counters", "\"AttemptNo\" >= 1 AND (\"DurationMs\" IS NULL OR \"DurationMs\" >= 0)");
                table.ForeignKey(
                    name: "FK_t_vibecommerce_core_email_attempts_t_vibecommerce_core_emai~",
                    column: x => x.JobId,
                    principalTable: "t_vibecommerce_core_email_jobs",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "t_vibecommerce_core_email_job_actions",
            columns: table => new
            {
                Id = table.Column<long>(type: "bigint", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                JobId = table.Column<long>(type: "bigint", nullable: false),
                NewJobId = table.Column<long>(type: "bigint", nullable: true),
                Action = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                ActorId = table.Column<long>(type: "bigint", nullable: false),
                ActorEmail = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                Reason = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: false),
                Evidence = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: true),
                RequestId = table.Column<Guid>(type: "uuid", nullable: false),
                RequestHash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                CreatedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_t_vibecommerce_core_email_job_actions", x => x.Id);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_core_email_job_actions_t_vibecommerce_core_e~",
                    column: x => x.JobId,
                    principalTable: "t_vibecommerce_core_email_jobs",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_core_email_attempts_JobId_AttemptNo",
            table: "t_vibecommerce_core_email_attempts",
            columns: new[] { "JobId", "AttemptNo" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_core_email_job_actions_ActorId_RequestId",
            table: "t_vibecommerce_core_email_job_actions",
            columns: new[] { "ActorId", "RequestId" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_core_email_job_actions_JobId",
            table: "t_vibecommerce_core_email_job_actions",
            column: "JobId");

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_core_email_jobs_BusinessType_BusinessId",
            table: "t_vibecommerce_core_email_jobs",
            columns: new[] { "BusinessType", "BusinessId" });

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_core_email_jobs_CreatedOn_Id",
            table: "t_vibecommerce_core_email_jobs",
            columns: new[] { "CreatedOn", "Id" },
            descending: new bool[0]);

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_core_email_jobs_IdempotencyKey",
            table: "t_vibecommerce_core_email_jobs",
            column: "IdempotencyKey",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_core_email_jobs_Lane_Priority_AvailableOn_Id",
            table: "t_vibecommerce_core_email_jobs",
            columns: new[] { "Lane", "Priority", "AvailableOn", "Id" },
            descending: new[] { false, true, false, false },
            filter: "\"Status\" IN (10, 20)");

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_core_email_jobs_LeaseUntil",
            table: "t_vibecommerce_core_email_jobs",
            column: "LeaseUntil",
            filter: "\"Status\" IN (30, 40)");

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_core_email_jobs_ParentId",
            table: "t_vibecommerce_core_email_jobs",
            column: "ParentId");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "t_vibecommerce_core_email_attempts");

        migrationBuilder.DropTable(
            name: "t_vibecommerce_core_email_job_actions");

        migrationBuilder.DropTable(
            name: "t_vibecommerce_core_email_jobs");
    }
}
