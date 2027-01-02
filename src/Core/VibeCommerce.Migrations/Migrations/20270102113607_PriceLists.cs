using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace VibeCommerce.Migrations.Migrations;

/// <inheritdoc />
public partial class _20270102113607_PriceLists : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "t_vibecommerce_pricing_price_lists",
            columns: table => new
            {
                Id = table.Column<long>(type: "bigint", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                Name = table.Column<string>(type: "character varying(450)", maxLength: 450, nullable: false),
                Description = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: true),
                IsActive = table.Column<bool>(type: "boolean", nullable: false),
                StartOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                EndOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                IsForEveryone = table.Column<bool>(type: "boolean", nullable: false),
                CreatedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                LatestUpdatedOn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_t_vibecommerce_pricing_price_lists", x => x.Id);
            });

        migrationBuilder.CreateTable(
            name: "t_vibecommerce_pricing_price_list_customer_groups",
            columns: table => new
            {
                PriceListId = table.Column<long>(type: "bigint", nullable: false),
                CustomerGroupId = table.Column<long>(type: "bigint", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_t_vibecommerce_pricing_price_list_customer_groups", x => new { x.PriceListId, x.CustomerGroupId });
                table.ForeignKey(
                    name: "FK_t_vibecommerce_pricing_price_list_customer_groups_t_vibecom~",
                    column: x => x.CustomerGroupId,
                    principalTable: "t_vibecommerce_core_customer_groups",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_pricing_price_list_customer_groups_t_vibeco~1",
                    column: x => x.PriceListId,
                    principalTable: "t_vibecommerce_pricing_price_lists",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "t_vibecommerce_pricing_price_list_items",
            columns: table => new
            {
                Id = table.Column<long>(type: "bigint", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                PriceListId = table.Column<long>(type: "bigint", nullable: false),
                ProductId = table.Column<long>(type: "bigint", nullable: false),
                Price = table.Column<decimal>(type: "numeric", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_t_vibecommerce_pricing_price_list_items", x => x.Id);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_pricing_price_list_items_t_vibecommerce_cata~",
                    column: x => x.ProductId,
                    principalTable: "t_vibecommerce_catalog_products",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_pricing_price_list_items_t_vibecommerce_pric~",
                    column: x => x.PriceListId,
                    principalTable: "t_vibecommerce_pricing_price_lists",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_pricing_price_list_customer_groups_CustomerG~",
            table: "t_vibecommerce_pricing_price_list_customer_groups",
            column: "CustomerGroupId");

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_pricing_price_list_items_PriceListId_Product~",
            table: "t_vibecommerce_pricing_price_list_items",
            columns: new[] { "PriceListId", "ProductId" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_pricing_price_list_items_ProductId",
            table: "t_vibecommerce_pricing_price_list_items",
            column: "ProductId");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "t_vibecommerce_pricing_price_list_customer_groups");

        migrationBuilder.DropTable(
            name: "t_vibecommerce_pricing_price_list_items");

        migrationBuilder.DropTable(
            name: "t_vibecommerce_pricing_price_lists");
    }
}
