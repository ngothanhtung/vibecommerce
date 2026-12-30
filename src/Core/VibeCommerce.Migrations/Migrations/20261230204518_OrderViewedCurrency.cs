using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VibeCommerce.Migrations.Migrations;

/// <inheritdoc />
public partial class _20261230204518_OrderViewedCurrency : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "ViewedCurrencyCode",
            table: "t_vibecommerce_orders_orders",
            type: "character varying(3)",
            maxLength: 3,
            nullable: true);

        migrationBuilder.AddColumn<decimal>(
            name: "ViewedCurrencyRate",
            table: "t_vibecommerce_orders_orders",
            type: "numeric(28,12)",
            precision: 28,
            scale: 12,
            nullable: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "ViewedCurrencyCode",
            table: "t_vibecommerce_orders_orders");

        migrationBuilder.DropColumn(
            name: "ViewedCurrencyRate",
            table: "t_vibecommerce_orders_orders");
    }
}
