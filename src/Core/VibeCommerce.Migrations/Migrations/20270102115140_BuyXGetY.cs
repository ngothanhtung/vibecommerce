using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VibeCommerce.Migrations.Migrations;

/// <inheritdoc />
public partial class _20270102115140_BuyXGetY : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<int>(
            name: "BuyQuantity",
            table: "t_vibecommerce_pricing_cart_rules",
            type: "integer",
            nullable: false,
            defaultValue: 0);

        migrationBuilder.AddColumn<int>(
            name: "GetQuantity",
            table: "t_vibecommerce_pricing_cart_rules",
            type: "integer",
            nullable: false,
            defaultValue: 0);

        migrationBuilder.AddColumn<bool>(
            name: "GetsSameProducts",
            table: "t_vibecommerce_pricing_cart_rules",
            type: "boolean",
            nullable: false,
            defaultValue: false);

        migrationBuilder.AddColumn<int>(
            name: "MaxUsesPerOrder",
            table: "t_vibecommerce_pricing_cart_rules",
            type: "integer",
            nullable: true);

        migrationBuilder.CreateTable(
            name: "t_vibecommerce_pricing_cart_rule_get_categories",
            columns: table => new
            {
                CartRuleId = table.Column<long>(type: "bigint", nullable: false),
                CategoryId = table.Column<long>(type: "bigint", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_t_vibecommerce_pricing_cart_rule_get_categories", x => new { x.CartRuleId, x.CategoryId });
                table.ForeignKey(
                    name: "FK_t_vibecommerce_pricing_cart_rule_get_categories_t_vibecomme~",
                    column: x => x.CartRuleId,
                    principalTable: "t_vibecommerce_pricing_cart_rules",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_pricing_cart_rule_get_categories_t_vibecomm~1",
                    column: x => x.CategoryId,
                    principalTable: "t_vibecommerce_catalog_categories",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "t_vibecommerce_pricing_cart_rule_get_products",
            columns: table => new
            {
                CartRuleId = table.Column<long>(type: "bigint", nullable: false),
                ProductId = table.Column<long>(type: "bigint", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_t_vibecommerce_pricing_cart_rule_get_products", x => new { x.CartRuleId, x.ProductId });
                table.ForeignKey(
                    name: "FK_t_vibecommerce_pricing_cart_rule_get_products_t_vibecommerc~",
                    column: x => x.CartRuleId,
                    principalTable: "t_vibecommerce_pricing_cart_rules",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_t_vibecommerce_pricing_cart_rule_get_products_t_vibecommer~1",
                    column: x => x.ProductId,
                    principalTable: "t_vibecommerce_catalog_products",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_pricing_cart_rule_get_categories_CategoryId",
            table: "t_vibecommerce_pricing_cart_rule_get_categories",
            column: "CategoryId");

        migrationBuilder.CreateIndex(
            name: "IX_t_vibecommerce_pricing_cart_rule_get_products_ProductId",
            table: "t_vibecommerce_pricing_cart_rule_get_products",
            column: "ProductId");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "t_vibecommerce_pricing_cart_rule_get_categories");

        migrationBuilder.DropTable(
            name: "t_vibecommerce_pricing_cart_rule_get_products");

        migrationBuilder.DropColumn(
            name: "BuyQuantity",
            table: "t_vibecommerce_pricing_cart_rules");

        migrationBuilder.DropColumn(
            name: "GetQuantity",
            table: "t_vibecommerce_pricing_cart_rules");

        migrationBuilder.DropColumn(
            name: "GetsSameProducts",
            table: "t_vibecommerce_pricing_cart_rules");

        migrationBuilder.DropColumn(
            name: "MaxUsesPerOrder",
            table: "t_vibecommerce_pricing_cart_rules");
    }
}
