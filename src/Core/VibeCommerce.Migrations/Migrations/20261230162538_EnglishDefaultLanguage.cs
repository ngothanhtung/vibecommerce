using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VibeCommerce.Migrations.Migrations;

/// <inheritdoc />
public partial class _20261230162538_EnglishDefaultLanguage : Migration
{
    // New stores start in English (FirstRunSetup.SetDefaultLanguage, called by the migrator). Nothing is changed
    // here: in an existing store it would switch the content language and the URLs of a live shop.

    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
    }
}
