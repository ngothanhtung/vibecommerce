using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VibeCommerce.Migrations.Migrations;

/// <inheritdoc />
public partial class _20261230160841_AddJapaneseAndKorean : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // A store may have added these languages itself on the Languages page: its rows (name, on/off) are kept.
        // LocalizationSeed then loads the bundled translations.
        migrationBuilder.Sql("""
            INSERT INTO t_vibecommerce_localization_cultures ("Id", "IsEnabled", "Name")
            VALUES ('ja-JP', TRUE, '日本語'), ('ko-KR', TRUE, '한국어')
            ON CONFLICT ("Id") DO NOTHING;
            """);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        // The languages stay: the store may own them, and translations point to them.
    }
}
