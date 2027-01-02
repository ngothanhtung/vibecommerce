#!/usr/bin/env python3
"""
Generates the "BeautyStore" sample data set (cosmetics, perfume and beauty tools for women) for the SampleData module.

Output: src/Core/Modules/VibeCommerce.Module.SampleData/SampleContent/BeautyStore/
  ResetToSampleData_Postgres.sql   one statement per line (PostgreSQL is the only supported database)
  CREDITS.md                       authors and licences of the photos
  Images/                          copied from ./images (cropped photos, see image-credits.json)

Run: python3 src/FrontStoreWeb/Themes/VibeCommerce.Theme.BeautyStore/sample-data/build_sample_data.py

Notes
- Shares its structure with the FashionStore script (copied, so each set can be regenerated on its own).
- Lipsticks and towels have a "Color" option (seeded ProductOption Id 1, shown as swatches), serums, creams and
  perfumes a "Size" option (Id 2, a price per volume). Each value is a child product (IsVisibleIndividually = false,
  NormalizedName = the value) linked to its parent with LinkType 1 (Super).
- SqlRepository runs every statement through EF Core ExecuteSqlRaw, which treats { } as format
  placeholders. Literal braces (widget and option JSON) are therefore doubled.
- Prices are in VND; the script also switches the store currency to vi-VN with 0 decimals.
"""
import json
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True  # no __pycache__ in the repo
sys.path.insert(0, str(HERE.parents[1] / "theme-kit"))
import sample_inventory as inv  # noqa: E402  (shared with the other sets: warehouses, documents, counts, ledger)
import sample_translations  # noqa: E402  (English, Japanese and Korean texts of the set)

REPO = HERE.parents[4]
OUT = REPO / "src/Core/Modules/VibeCommerce.Module.SampleData/SampleContent/BeautyStore"
IMAGES_SRC = HERE / "images"
CREDITS = json.loads((HERE / "image-credits.json").read_text(encoding="utf-8"))

ADMIN_ID = 10          # admin@vibecommerce.com (seeded)
TAX_CLASS_ID = 1       # Standard VAT (seeded)
COLOR_OPTION_ID = 1    # ProductOption "Color" (seeded)
SIZE_OPTION_ID = 2     # ProductOption "Size" (seeded)
TS = "2025-01-01T08:00:00+07:00"  # must be in the past: widgets use it as PublishStart

# ---------------------------------------------------------------------------
# Data
# ---------------------------------------------------------------------------
CATEGORIES = [
    # id, name, slug, parent, display order (CategoryMenuViewComponent sorts DESCENDING: higher shows first)
    (1, "Trang điểm", "trang-diem", None, 4),
    (2, "Chăm sóc da", "cham-soc-da", None, 3),
    (3, "Hương thơm và cơ thể", "huong-thom-co-the", None, 2),
    (4, "Dụng cụ làm đẹp", "dung-cu-lam-dep", None, 1),
    (5, "Son môi", "son-moi", 1, 2),
    (6, "Má và nền", "ma-va-nen", 1, 1),
    (7, "Mắt", "trang-diem-mat", 1, 0),
    (8, "Nước hoa", "nuoc-hoa", 3, 1),
    (9, "Tắm và chăm sóc cơ thể", "tam-cham-soc-co-the", 3, 0),
    (10, "Cọ trang điểm", "co-trang-diem", 4, 1),
    (11, "Tóc, móng và phụ kiện", "toc-mong-phu-kien", 4, 0),
]

# Category thumbnails: a copy of one product photo per category, saved as beautystore-category-<slug>.jpg with its own
# media row (the back office renames a category's media row when its image is replaced, and deleting a product image
# deletes the file, so neither may be shared with a product).
CATEGORY_IMAGES = {1: "blush-compact", 2: "night-cream", 3: "rose-perfume", 4: "manicure-kit", 5: "velvet-lipstick", 6: "blush-palette", 7: "rose-eyeshadow", 8: "floral-perfume", 9: "spa-towel", 10: "powder-brush", 11: "makeup-pouch"}


def category_image_files():
    """Category id -> (thumbnail file name, source photo in ./images)."""
    return {cid: (f"beautystore-category-{slug}.jpg", f"beautystore-{CATEGORY_IMAGES[cid]}.jpg") for cid, _name, slug, *_ in CATEGORIES}


BRANDS = [
    (1, "Phấn Hoa", "phan-hoa"),
    (2, "Sương Mai", "suong-mai"),
    (3, "Hương Vườn", "huong-vuon"),
    (4, "Mộc Lan", "moc-lan"),
    (5, "Thảo Mộc Đà Lạt", "thao-moc-da-lat"),
]


def shades(*items):
    """Shades of a product: option "Color", value = the shade's name, shown as a swatch of its colour."""
    return (COLOR_OPTION_ID, "color", [(name, code, slug, None) for name, code, slug in items])


def volumes(*items):
    """Bottle sizes of a product: option "Size", each with its own price."""
    return (SIZE_OPTION_ID, "text", [(name, name, name.replace(" ", "-"), price) for name, price in items])


# id, name, slug, image key, categories, brand, price, old price, featured, variants, pack, how to use, short, description
PRODUCTS = [
    (1, "Son lì mịn như nhung", "son-li-min-nhu-nhung", "velvet-lipstick", [1, 5], 1, 289000, None, True,
     shades(("Đỏ tươi", "#d5202a", "do-tuoi"), ("Hồng đất", "#b9525c", "hong-dat"), ("Đỏ dâu", "#b3122f", "do-dau")),
     "Thỏi 3,5 g", "Thoa từ giữa môi ra khoé, thấm khăn giấy rồi thoa thêm một lớp",
     "Chất son lì nhưng mềm, không làm khô môi.", "Son lì có bơ hạt mỡ và dầu jojoba nên lướt nhẹ, không lộ vân môi. Ba màu đỏ và hồng dễ dùng hằng ngày."),
    (2, "Son thỏi đỏ cổ điển", "son-thoi-do-co-dien", "classic-red-lipstick", [1, 5], 1, 349000, 420000, True,
     shades(("Đỏ cam", "#e2341d", "do-cam"), ("Đỏ rượu", "#7a1430", "do-ruou")),
     "Thỏi 3,8 g, vỏ kim loại", "Viền môi trước để đường son sắc nét",
     "Sắc đỏ lên chuẩn màu chỉ sau một lần thoa.", "Thỏi son vỏ kim loại, đầu son cắt vát để dễ đi viền môi. Chất son bán lì, giữ màu qua bữa ăn nhẹ."),
    (3, "Son kem lì năm sắc", "son-kem-li-nam-sac", "liquid-lipstick", [1, 5], 1, 259000, None, False,
     shades(("Cam đào", "#e8806c", "cam-dao"), ("San hô", "#e4503f", "san-ho"), ("Mận chín", "#5c1120", "man-chin"), ("Hồng đào", "#cf6f66", "hong-dao"), ("Đỏ thẫm", "#a3121f", "do-tham")),
     "Tuýp 5 ml, đầu cọ mềm", "Chấm ba điểm lên môi rồi tán đều, chờ một phút cho son khô",
     "Son kem mỏng nhẹ, năm màu từ cam đào đến mận chín.", "Kết cấu kem lỏng, khô thành lớp lì mỏng nhẹ. Có thể tán lòng môi hoặc đánh cả môi tuỳ ý."),
    (4, "Son bóng dưỡng môi hồng", "son-bong-duong-moi-hong", "lip-gloss", [1, 5], 1, 199000, None, False, None,
     "Tuýp 6 ml", "Thoa riêng hoặc phủ lên lớp son lì",
     "Môi căng bóng, không dính tóc.", "Son bóng ánh hồng có vitamin E và dầu hạt nho. Chất son không dính, dùng riêng hoặc phủ lên son lì đều đẹp."),
    (5, "Bảng má hồng tám ô", "bang-ma-hong-tam-o", "blush-palette", [1, 6], 1, 459000, 540000, True, None,
     "8 ô x 3 g", "Lấy ít phấn, tán từ gò má lên thái dương",
     "Tám sắc hồng, cam và nâu đất trong một bảng.", "Tám ô má hồng dạng kem phấn, trộn được với nhau để ra màu hợp với da. Bảng có nắp kín, dễ mang theo."),
    (6, "Phấn má hồng kèm gương", "phan-ma-hong-kem-guong", "blush-compact", [1, 6], 1, 239000, None, False, None,
     "Hộp 5 g, có gương", "Mỉm cười rồi dặm phấn lên phần má nhô cao",
     "Hộp nhỏ bằng lòng bàn tay, có gương.", "Phấn má hồng nén mịn, màu hồng nhạt hợp với da sáng đến trung bình. Hộp tròn có gương, bỏ vừa túi nhỏ."),
    (7, "Phấn phủ nén kiềm dầu", "phan-phu-nen-kiem-dau", "pressed-powder", [1, 6], 1, 329000, None, False, None,
     "Hộp 10 g, có bông phấn", "Dặm nhẹ lên vùng chữ T, dặm lại khi cần",
     "Lớp phủ mỏng, giảm bóng dầu ở vùng chữ T.", "Phấn phủ hạt mịn, không màu khi lên da nên dùng được với nhiều tông nền. Hộp có gương và ngăn đựng bông phấn."),
    (8, "Bảng mắt tông hồng khói", "bang-mat-tong-hong-khoi", "rose-eyeshadow", [1, 7], 1, 549000, None, True, None,
     "12 ô x 1,2 g, có gương lớn", "Tán màu nhạt khắp bầu mắt, nhấn màu đậm ở đuôi mắt",
     "Mười hai ô lì và nhũ, từ hồng phấn đến tím khói.", "Bảng phấn mắt tông hồng khói với cả ô lì lẫn ô nhũ. Gương lớn trong nắp hộp tiện trang điểm khi đi du lịch."),
    (9, "Bảng mắt nhiều màu chuyên nghiệp", "bang-mat-nhieu-mau-chuyen-nghiep", "rainbow-eyeshadow", [1, 7], 1, 890000, 1050000, False, None,
     "120 ô màu", "Dùng cọ dẹt cho màu đậm, cọ tán cho màu nhạt",
     "Đủ dải màu cho chụp ảnh, sân khấu và cô dâu.", "Bảng 120 ô phấn mắt gồm màu lì, nhũ và nhung. Hợp với thợ trang điểm và người thích thử nhiều phong cách."),
    (10, "Bảng mắt mini kèm cọ", "bang-mat-mini-kem-co", "eyeshadow-mini", [1, 7], 1, 219000, None, False, None,
     "10 ô x 0,8 g, kèm cọ hai đầu", "Dùng đầu mút cho màu nhũ, đầu cọ để tán viền",
     "Mười ô nhũ nướng, kèm cọ hai đầu.", "Bảng mắt nhỏ gọn với mười ô nhũ nướng và cọ hai đầu. Nắp trong suốt nên nhìn thấy ngay màu cần dùng."),
    (11, "Tinh chất vitamin C", "tinh-chat-vitamin-c", "vitamin-serum", [2], 2, 390000, None, True,
     volumes(("15 ml", 390000), ("30 ml", 650000)),
     "Chai thuỷ tinh nâu, ống nhỏ giọt", "Nhỏ 3 giọt lên da sạch buổi sáng, sau đó bôi kem chống nắng",
     "Tinh chất dạng nước, thấm nhanh.", "Tinh chất vitamin C trong chai thuỷ tinh nâu để tránh ánh sáng. Nên thử trên vùng da nhỏ trước khi dùng cả mặt."),
    (12, "Kem dưỡng ẩm ban ngày", "kem-duong-am-ban-ngay", "day-cream", [2], 2, 420000, 490000, True, None,
     "Hũ thuỷ tinh 50 ml", "Lấy lượng bằng hạt đậu, vỗ nhẹ lên mặt và cổ",
     "Kem nhẹ, thấm nhanh, hợp lót trang điểm.", "Kem dưỡng ẩm có glycerin và chiết xuất rau má. Thấm nhanh nên dùng được trước lớp trang điểm."),
    (13, "Kem dưỡng da ban đêm", "kem-duong-da-ban-dem", "night-cream", [2], 2, 480000, None, False,
     volumes(("50 ml", 480000), ("100 ml", 790000)),
     "Hũ có nắp trong giữ kem sạch", "Thoa sau bước tinh chất, trước khi ngủ 30 phút",
     "Kem đặc hơn cho da khô và phòng máy lạnh.", "Kem dưỡng đêm giàu bơ hạt mỡ và dầu hoa anh thảo. Hợp với da khô hoặc người ngủ phòng máy lạnh."),
    (14, "Dầu dưỡng hương thảo", "dau-duong-huong-thao", "rosemary-oil", [2], 5, 260000, None, False, None,
     "Chai thuỷ tinh 50 ml", "Làm ấm vài giọt trong lòng bàn tay, thoa lên da hoặc ngọn tóc",
     "Dầu nền hạnh nhân, hương thảo dịu.", "Dầu hạnh nhân ngâm lá hương thảo trồng ở Đà Lạt. Dùng để massage cơ thể hoặc dưỡng ngọn tóc khô."),
    (15, "Nước hoa hồng phấn", "nuoc-hoa-hong-phan", "rose-perfume", [3, 8], 3, 690000, None, True,
     volumes(("30 ml", 690000), ("50 ml", 990000), ("100 ml", 1590000)),
     "Chai thuỷ tinh thắt nơ", "Xịt lên cổ tay và sau tai, cách da 15 cm",
     "Hoa hồng, phấn và chút xạ hương trắng.", "Mở đầu bằng quả lê, giữa là hoa hồng và mẫu đơn, cuối là xạ hương trắng. Hợp dùng ban ngày và nơi công sở."),
    (16, "Nước hoa vườn hoa trắng", "nuoc-hoa-vuon-hoa-trang", "floral-perfume", [3, 8], 3, 750000, None, False,
     volumes(("30 ml", 750000), ("50 ml", 1090000)),
     "Chai thuỷ tinh cắt cạnh", "Xịt lên áo hoặc tóc để hương giữ lâu hơn",
     "Hoa nhài, cẩm chướng và gỗ tuyết tùng.", "Hương hoa trắng tươi mát với nhài và cẩm chướng, nền gỗ tuyết tùng ấm. Hợp buổi tối và những dịp đặc biệt."),
    (17, "Xà phòng thủ công sữa dê", "xa-phong-thu-cong-sua-de", "handmade-soap", [3, 9], 5, 85000, None, False, None,
     "Bánh 100 g", "Để ráo sau khi dùng, tránh ngâm nước",
     "Xà phòng ủ lạnh, bọt mịn.", "Bánh xà phòng làm thủ công từ sữa dê và dầu dừa, ủ sáu tuần. Bọt mịn, tắm xong da không bị căng khô."),
    (18, "Khăn tắm cotton mềm", "khan-tam-cotton-mem", "spa-towel", [3, 9], 5, 220000, 280000, False,
     shades(("Hồng phấn", "#eeb9c4", "hong-phan"), ("Trắng", "#f7f5f3", "trang")),
     "100% cotton, 70 x 140 cm", "Giặt máy 40 độ, không dùng nước xả vải",
     "Dày 500 gsm, thấm nước nhanh.", "Khăn tắm cotton sợi dài dày 500 gsm, mềm và thấm nước nhanh. Hai màu dễ phối trong phòng tắm."),
    (19, "Lược gỗ lông tự nhiên", "luoc-go-long-tu-nhien", "hair-brush", [4, 11], 4, 310000, None, True, None,
     "Dài 22 cm, cán gỗ sơn bóng", "Chải từ ngọn lên chân tóc khi tóc khô",
     "Cán gỗ vừa tay, lông mềm không rát da đầu.", "Lược đệm hơi cán gỗ, lông tự nhiên giúp tóc suôn và bớt tĩnh điện. Hợp với tóc thẳng đến gợn sóng."),
    (20, "Cọ phủ phấn đầu tròn", "co-phu-phan-dau-tron", "powder-brush", [4, 10], 4, 179000, None, False, None,
     "Dài 17 cm, lông tổng hợp", "Chấm phấn, gõ nhẹ cán cọ rồi phủ đều",
     "Lông tổng hợp mềm, dày, không rụng.", "Cọ phủ đầu tròn, lông tổng hợp dày và mềm. Dùng cho phấn phủ, má hồng hay phấn bắt sáng."),
    (21, "Bộ cọ trang điểm kèm bao cuộn", "bo-co-trang-diem-kem-bao-cuon", "brush-roll", [4, 10], 4, 890000, 1090000, True, None,
     "24 cây, bao cuộn giả da", "Giặt cọ mỗi tuần bằng dầu gội dịu nhẹ",
     "Đủ 24 cây cho mặt, mắt và môi.", "Bộ 24 cây cọ từ cọ nền đến cọ kẻ mắt, xếp trong bao cuộn giả da. Mỗi cây có ngăn riêng nên lông cọ không bị bẹp."),
    (22, "Cọ nền đầu oval", "co-nen-dau-oval", "oval-brush", [4, 10], 4, 149000, None, False, None,
     "Bộ 3 cỡ", "Tán kem nền theo chiều từ giữa mặt ra ngoài",
     "Lông dày, tán kem nền nhanh và đều.", "Ba cây cọ đầu oval lông dày, cán cong dễ cầm. Tán kem nền và kem che khuyết điểm mà không để lại vệt."),
    (23, "Bộ dụng cụ làm móng tại nhà", "bo-dung-cu-lam-mong-tai-nha", "manicure-kit", [4, 11], 4, 269000, None, True, None,
     "3 lọ sơn, 5 dũa, bấm móng, tách ngón", "Dũa một chiều, sơn lớp mỏng và chờ khô giữa các lớp",
     "Sơn, dũa, bấm móng và miếng tách ngón.", "Trọn bộ làm móng tại nhà gồm ba lọ sơn, dũa các loại, bấm móng và miếng tách ngón. Hợp làm quà tặng bạn thân."),
    (24, "Túi đựng mỹ phẩm hoạ tiết", "tui-dung-my-pham-hoa-tiet", "makeup-pouch", [4, 11], 4, 159000, None, False, None,
     "22 x 15 cm, lót chống thấm", "Lau lớp lót bằng khăn ẩm",
     "Lớp lót chống thấm, miệng túi mở rộng.", "Túi đựng mỹ phẩm viền hồng, lót chống thấm nên phấn hay kem dây ra vẫn lau sạch. Vừa một bộ cọ và vài thỏi son."),
]

# Variants: (parent id, option value) -> child product id, in the order build_rows() creates them (from 101).
VARIANTS = {}
for _p in PRODUCTS:
    for _value, *_ in _p[9][2] if _p[9] else []:
        VARIANTS[(_p[0], _value)] = 101 + len(VARIANTS)


def variants_of(*pids):
    return [child for (pid, _value), child in VARIANTS.items() if pid in pids]


# Combos (Module.Inventory ProductComponent): no stock of their own, sold from their components' stock (simple
# products or one variant of a product, never a parent with variants).
# id, name, slug, image key, categories, price, short, description, parts
COMBOS = [
    (25, "Set trang điểm hằng ngày", "set-trang-diem-hang-ngay", "combo-everyday-makeup", [1], 629000,
     "Son lì, phấn má hồng và cọ phủ phấn cho buổi sáng bận rộn.",
     "Ba món đủ cho lớp trang điểm mười phút: son lì màu hồng đất, phấn má hồng kèm gương và cọ phủ phấn. Mua theo set rẻ hơn mua lẻ.",
     [(VARIANTS[(1, "Hồng đất")], 1), (6, 1), (20, 1)]),
    (26, "Bộ dưỡng da ba bước", "bo-duong-da-ba-buoc", "combo-skincare", [2], 1190000,
     "Tinh chất, kem dưỡng và dầu massage trong một hộp quà.",
     "Tinh chất vitamin C 30 ml, kem dưỡng ẩm ban ngày và dầu dưỡng hương thảo, gói sẵn trong hộp quà.",
     [(VARIANTS[(11, "30 ml")], 1), (12, 1), (14, 1)]),
]

# product id -> (rating, title, comment, reviewer)
REVIEWS = [
    (1, 5, "Màu lên đẹp", "Son mềm, không khô môi, màu hồng đất hợp da ngăm.", "Ngọc Trâm"),
    (12, 5, "Thấm nhanh", "Dùng buổi sáng rồi trang điểm không bị vón.", "Thu Hà"),
    (21, 4, "Bộ cọ đáng tiền", "Lông cọ mềm, bao cuộn chắc chắn, mang đi làm rất gọn.", "Minh Châu"),
]

CAROUSEL = [  # image key, caption, sub caption, link text, target
    ("banner-lips", "Son mới cho mùa hoa", "Lì, bóng và son kem", "Xem son môi", "/son-moi"),
    ("banner-palette", "Bảng màu cho mọi ánh nhìn", "Phấn mắt, má hồng", "Xem đồ trang điểm", "/trang-diem"),
    ("banner-spa", "Spa nhỏ tại nhà", "Khăn cotton, xà phòng, dầu dưỡng", "Xem đồ chăm sóc cơ thể", "/tam-cham-soc-co-the"),
]

PRODUCT_WIDGETS = [  # id, name, category id, number, order by
    (2, "Hàng mới về", None, 8, "Newest"),
    (3, "Đang giảm giá", None, 4, "Discount"),
    (4, "Góc trang điểm", 1, 4, "Newest"),
    (5, "Chăm sóc da mỗi ngày", 2, 4, "Newest"),
]

PAGES = [  # id, name, slug, body
    (1, "Trung tâm hỗ trợ", "help-center",
     "<h1>Trung tâm hỗ trợ</h1><p>Bạn được đổi trả trong 7 ngày nếu sản phẩm còn nguyên niêm phong. Nếu chưa chắc màu son hay phấn nền hợp với mình, hãy nhắn cho cửa hàng trước khi đặt.</p><p>Cập nhật nội dung trang này trong phần quản trị.</p>"),
    (2, "Về Beauty Store", "about-us",
     "<h1>Về Beauty Store</h1><p>Beauty Store chọn mỹ phẩm, nước hoa và dụng cụ làm đẹp cho phụ nữ, ưu tiên thương hiệu nhỏ ghi rõ thành phần và cách dùng.</p>"),
    (3, "Điều khoản sử dụng", "terms-of-use",
     "<h1>Điều khoản sử dụng</h1><p>Nội dung mẫu. Cập nhật điều khoản của cửa hàng bạn trong phần quản trị.</p>"),
]

# ---------------------------------------------------------------------------
# Inventory (replayed by theme-kit/sample_inventory.py: the ledger always adds up to the stocks)
# ---------------------------------------------------------------------------
PRODUCT_NAMES = {p[0]: p[1] for p in PRODUCTS} | {child: f"{next(p[1] for p in PRODUCTS if p[0] == pid)} {value}" for (pid, value), child in VARIANTS.items()}
PRICES = {p[0]: p[6] for p in PRODUCTS} | {VARIANTS[(p[0], value)]: price or p[6] for p in PRODUCTS if p[9] for value, _display, _slug, price in p[9][2]}
HCM, HN, DN, Q1 = 1, 2, 3, 4  # warehouses (1 = the seeded one, renamed)


def inventory_story(i):
    def cost(pid, factor=1.0):
        return unit_cost(PRICES[pid], factor)

    def lines(pids, qty, factor=1.0, note=None):
        return [(pid, qty, cost(pid, factor), note) for pid in pids]

    def out(pids, qty, note=None):
        return [(pid, qty, None, note) for pid in pids]

    V = VARIANTS
    i.warehouse(HCM, "HCM", "Kho tổng TP.HCM", 1)
    i.warehouse(HN, "HN", "Kho Hà Nội", 2, {"contact": "Nguyễn Thu Trang", "phone": "0243 784 5520", "line1": "Số 9 ngõ 82 Dịch Vọng Hậu", "province": 1, "district": 166})
    i.warehouse(DN, "DN", "Kho Đà Nẵng", 3, {"contact": "Trần Quốc Việt", "phone": "0236 382 6611", "line1": "120 Bạch Đằng", "province": 48, "district": 20242})
    i.warehouse(Q1, "Q1", "Kho showroom Quận 1 (đã đóng)", 9, {"contact": "Lý Ngọc Hân", "phone": "028 3822 0099", "line1": "35 Lê Thánh Tôn", "province": 79}, active=False)

    #          id code       name                                tax code      contact             phone            email                           address
    i.supplier(1, "NCC-PH", "Công ty TNHH Mỹ phẩm Phấn Hoa", "0317654321", "Trần Thị Hoa", "028 3512 4120", "kinhdoanh@phanhoa.example", "86 Trần Phú, Quận 5, TP.HCM",
               "Son, phấn; công nợ 30 ngày.")
    i.supplier(2, "NCC-SM", "Công ty Dược mỹ phẩm Sương Mai", "0318765432", "Phạm Gia Khánh", "0909 812 455", "order@suongmai.example", "Lô B4, KCN Tân Tạo, Bình Tân, TP.HCM",
               "Bảo quản dưới 30 độ khi vận chuyển.")
    i.supplier(3, "NCC-HV", "Xưởng nước hoa Hương Vườn", "0109876543", "Lâm Chí Thanh", "0938 220 167", "xuong@huongvuon.example", "Phú Nghĩa, Chương Mỹ, Hà Nội")
    i.supplier(4, "NCC-ML", "Công ty Dụng cụ làm đẹp Mộc Lan", "0319876543", "Huỳnh Văn Lộc", "028 3812 1234", "sales@moclan.example", "45/2 Tân Kỳ Tân Quý, Tân Phú, TP.HCM")
    i.supplier(5, "NCC-TMDL", "HTX Thảo mộc Đà Lạt", "5801234567", "Đinh Thị Lụa", "0263 385 6677", None, "12 Phù Đổng Thiên Vương, Đà Lạt, Lâm Đồng")
    i.supplier(6, "NCC-KT", "Đại lý mỹ phẩm Kim Thoa", None, "Võ Văn Bảy", "0918 330 442", None, "Tân Phú, TP.HCM", "Ngừng hợp tác do giao trễ.", active=False)

    with_variants = [p[0] for p in PRODUCTS if p[9]]
    simple = [p[0] for p in PRODUCTS if not p[9]]

    # Opening balances when the ledger started (the closed showroom still had a few pieces then).
    for pid in variants_of(*with_variants):
        i.opening(HCM, pid, 25, cost(pid))
        i.opening(HN, pid, 10, cost(pid))
    for pid in simple:
        i.opening(HCM, pid, 40, cost(pid))
        i.opening(HN, pid, 20, cost(pid))
    for pid in [V[(1, "Đỏ tươi")], V[(15, "50 ml")], 8]:
        i.opening(Q1, pid, 3, cost(pid, 0.95))

    D = inv
    i.document(1, D.DOC_RECEIPT, D.PURCHASE, HCM, D.Ago(50, 9), lines(variants_of(1, 2, 3), 20, 1.05), supplier=1, reference="PH-1021",
               note="Son mới cho mùa hoa")
    i.document(2, D.DOC_RECEIPT, D.PURCHASE, HCM, D.Ago(46, 9), lines(variants_of(11, 13), 15) + lines([12], 30), supplier=2, reference="SM-0877")
    i.document(3, D.DOC_TRANSFER, D.TRANSFER, Q1, D.Ago(44, 16), out([V[(1, "Đỏ tươi")], V[(15, "50 ml")], 8], 3), to_warehouse=HCM, received=D.Ago(43, 10),
               note="Đóng showroom Quận 1, chuyển hàng về kho tổng")
    i.document(4, D.DOC_RECEIPT, D.PURCHASE, HN, D.Ago(40, 9), lines(variants_of(15, 16), 8), supplier=3, reference="HV-0118")
    i.document(5, D.DOC_TRANSFER, D.TRANSFER, HCM, D.Ago(36, 14), out(variants_of(1, 11), 8) + out([4, 12, 20], 10),
               to_warehouse=DN, received=D.Ago(35, 9), note="Hàng cho kho Đà Nẵng mở bán")
    i.document(6, D.DOC_RECEIPT, D.PURCHASE, HCM, D.Ago(34, 10), lines([19, 20, 22, 24], 20) + lines([21, 23], 15, 1.02), supplier=4,
               reference="ML-0456")
    i.document(7, D.DOC_ISSUE, D.DAMAGED, HCM, D.Ago(30, 17), [(5, 1, None, "Vỡ phấn khi vận chuyển"), (V[(13, "50 ml")], 2, None, "Rò nắp hũ")],
               note="Kiểm hàng lỗi cuối tháng")
    i.document(8, D.DOC_ISSUE, D.RETURN_TO_SUPPLIER, HCM, D.Ago(27, 11), out([V[(2, "Đỏ rượu")]], 4, "Sai màu so với mẫu"), supplier=1)
    i.document(9, D.DOC_RECEIPT, D.PURCHASE, DN, D.Ago(24, 9), lines([14, 17], 15, 1.1), supplier=5, reference="DL-0091",
               status=D.CANCELLED, cancelled=D.Ago(23, 8), cancel_reason="Sai đơn giá, đã lập lại phiếu PN000010")
    i.document(10, D.DOC_RECEIPT, D.PURCHASE, DN, D.Ago(23, 9), lines([14, 17], 15), supplier=5, reference="DL-0091")
    i.document(11, D.DOC_ISSUE, D.GIFT, HN, D.Ago(20, 15), out([4], 3), note="Quà tặng KOL buổi ra mắt son mới")
    i.document(12, D.DOC_ISSUE, D.INTERNAL_USE, HCM, D.Ago(16, 10), out([V[(3, "San hô")], 8], 1), note="Làm hàng thử tại quầy")
    i.document(13, D.DOC_ISSUE, D.DAMAGED, DN, D.Ago(14, 16), out([12], 2, "Móp hộp"), note="Hàng lỗi phát hiện khi soạn đơn")
    i.document(14, D.DOC_RECEIPT, D.PURCHASE, HCM, D.Ago(12, 9), lines(variants_of(15), 10, 1.1), supplier=3, reference="HV-0131",
               note="Giá tinh dầu tăng 10%")
    i.document(15, D.DOC_TRANSFER, D.TRANSFER, HCM, D.Ago(9, 14), out([V[(1, "Hồng đất")], 5, 21], 4), to_warehouse=HN, received=D.Ago(8, 10))
    i.document(16, D.DOC_RECEIPT, D.OTHER_RECEIPT, HN, D.Ago(4, 10), lines([24], 5), status=D.CANCELLED, cancel_reason="Lập trùng phiếu")
    i.document(17, D.DOC_TRANSFER, D.TRANSFER, HCM, D.Ago(2, 15), out(variants_of(3), 3) + out([6], 5), to_warehouse=DN,
               status=D.IN_TRANSIT, note="Gửi chành xe, dự kiến tới sau 2 ngày")
    i.document(18, D.DOC_RECEIPT, D.PURCHASE, HCM, D.Ago(1, 9), lines([7, 10], 20, 1.05), supplier=1, reference="PH-1102", status=D.PENDING,
               note="Chờ QC kiểm hàng")
    i.document(19, D.DOC_ISSUE, D.DAMAGED, HCM, D.Ago(1, 17), out([V[(18, "Trắng")]], 1, "Khăn bị ố"), status=D.DRAFT)

    i.count(1, HN, D.Ago(18, 7), differences={V[(2, "Đỏ cam")]: (-1, "Thiếu 1 thỏi, nghi nhầm màu"), V[(2, "Đỏ rượu")]: (1, "Thừa 1 thỏi"), 24: (-1, "Mất tem")},
            completed=D.Ago(18, 12), note="Kiểm kê định kỳ")
    i.count(2, HCM, D.Ago(6, 7), products=[8, 9, 21, *variants_of(15)], differences={21: (-1, "Rách bao cuộn, chuyển hàng lỗi")},
            completed=D.Ago(6, 10), note="Kiểm hàng giá trị cao")
    i.count(3, DN, D.Ago(1, 7), differences={4: (-1, None)}, uncounted=[14, 17], status=D.COUNTING, note="Đang đếm kho Đà Nẵng")

    # Reorder levels: a low-stock alert shows when what can be sold falls to the level.
    for pid in variants_of(*with_variants):
        i.min_quantity(HCM, pid, 8)
        i.min_quantity(HN, pid, 11 if pid == V[(3, "San hô")] else 3)  # one level above the stock: shows the alert
    for pid in simple:
        i.min_quantity(HCM, pid, 10)
        i.min_quantity(HN, pid, 5)
    for pid in [*variants_of(1, 11), 4, 12, 20, 14, 17]:
        i.min_quantity(DN, pid, 5)


# ---------------------------------------------------------------------------
# Dialects
# ---------------------------------------------------------------------------
DIALECTS = {
    "postgres": {"file": "ResetToSampleData_Postgres.sql", "q": lambda n: f'"{n}"', "table": lambda t: f'"{t}"',
                 "true": "true", "false": "false", "nstr": ""},
}

DELETE_ORDER = [
    # Cash register history goes with the orders it points to (registers, paired devices, tables and kitchen
    # settings stay: they are configuration).
    "t_vibecommerce_pos_sales", "t_vibecommerce_pos_kitchen_tickets", "t_vibecommerce_pos_tab_lines", "t_vibecommerce_pos_tabs",
    "t_vibecommerce_pos_cash_movements", "t_vibecommerce_pos_shifts",
    "t_vibecommerce_inventory_stock_reservations", "t_vibecommerce_inventory_stock_movements", "t_vibecommerce_inventory_stock_count_items", "t_vibecommerce_inventory_stock_counts",
    "t_vibecommerce_inventory_stock_document_items", "t_vibecommerce_inventory_stock_documents", "t_vibecommerce_inventory_product_components",
    "t_vibecommerce_inventory_product_back_in_stock_subscriptions", "t_vibecommerce_cms_menu_items", "t_vibecommerce_core_entities", "t_vibecommerce_shopping_cart_cart_items",
    "t_vibecommerce_checkouts_checkout_items", "t_vibecommerce_checkouts_checkouts", "t_vibecommerce_wish_list_wish_list_items", "t_vibecommerce_wish_list_wish_lists",
    "t_vibecommerce_payments_payment_refunds", "t_vibecommerce_payments_payments", "t_vibecommerce_shipments_shipment_items", "t_vibecommerce_shipments_shipments", "t_vibecommerce_pricing_cart_rule_usages",
    "t_vibecommerce_pricing_cart_rules", "t_vibecommerce_orders_order_histories", "t_vibecommerce_orders_return_requests", "t_vibecommerce_orders_order_items", "t_vibecommerce_orders_orders",
    "t_vibecommerce_inventory_stocks", "t_vibecommerce_product_comparison_comparing_products", "t_vibecommerce_catalog_product_attribute_values",
    "t_vibecommerce_catalog_product_option_combinations", "t_vibecommerce_catalog_product_option_values", "t_vibecommerce_catalog_product_attributes",
    "t_vibecommerce_catalog_product_attribute_groups", "t_vibecommerce_catalog_product_media", "t_vibecommerce_catalog_product_categories", "t_vibecommerce_catalog_product_links",
    "t_vibecommerce_catalog_product_price_histories", "t_vibecommerce_catalog_products", "t_vibecommerce_catalog_categories", "t_vibecommerce_news_news_items", "t_vibecommerce_core_media",
    "t_vibecommerce_catalog_brands", "t_vibecommerce_catalog_product_template_product_attributes", "t_vibecommerce_catalog_product_templates", "t_vibecommerce_cms_pages",
    "t_vibecommerce_core_widget_placements", "t_vibecommerce_core_widget_instances", "t_vibecommerce_reviews_replies", "t_vibecommerce_reviews_reviews",
]


class Raw(str):
    """A value emitted verbatim (already rendered for the dialect)."""


class Ts:
    """A DateTimeOffset value."""



def unit_cost(price, factor=1.0):
    """Sample purchase cost: 60% of the selling price (times a factor: purchase prices move), rounded to 1,000 VND."""
    return round(price * 0.6 * factor / 1000) * 1000


class Bool:
    def __init__(self, v):
        self.v = v


class Money:
    def __init__(self, v):
        self.v = v


def render(value, d, name):
    if value is None:
        return "NULL"
    if isinstance(value, Raw):
        return value
    if isinstance(value, Bool):
        return DIALECTS[name]["true"] if value.v else DIALECTS[name]["false"]
    if isinstance(value, Money):
        return f"{value.v:.2f}"
    if isinstance(value, Ts):
        return "'" + TS.replace("T", " ") + "'"
    if isinstance(value, int):
        return str(value)
    text = str(value).replace("'", "''")
    return f"{d['nstr']}'{text}'"


def json_literal(obj):
    # Doubled braces: ExecuteSqlRaw treats { } as format placeholders.
    text = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    return text.replace("{", "{{").replace("}", "}}").replace("'", "''")


def build_rows():
    rows = {}  # table -> (columns, [values])

    def add(table, cols, values):
        rows.setdefault(table, (cols, []))[1].append(values)

    inventory = inv.Inventory(add, Raw, Bool, Ts(), ADMIN_ID)

    media_ids = {}
    for i, key in enumerate(sorted(CREDITS), start=1):
        media_ids[key] = i
        add("t_vibecommerce_core_media", ["Id", "Caption", "FileSize", "FileName", "MediaType"], [i, None, 0, key, 1])  # 1 = MediaType.Image

    category_media = {}
    for cid, (file, _source) in category_image_files().items():
        category_media[cid] = media_ids[file] = len(media_ids) + 1
        add("t_vibecommerce_core_media", ["Id", "Caption", "FileSize", "FileName", "MediaType"], [media_ids[file], None, 0, file, 1])

    def media(key):
        return media_ids[f"beautystore-{key}.jpg"]

    entity_id = 0
    entity_for_category = {}
    for cid, name, slug, parent, order in CATEGORIES:
        add("t_vibecommerce_catalog_categories",
            ["Id", "Name", "Slug", "MetaTitle", "MetaKeywords", "MetaDescription", "Description", "DisplayOrder",
             "IsPublished", "IncludeInMenu", "IsDeleted", "ParentId", "ThumbnailImageId"],
            [cid, name, slug, None, None, None, None, order, Bool(True), Bool(True), Bool(False), parent, category_media[cid]])
        entity_id += 1
        entity_for_category[cid] = entity_id
        add("t_vibecommerce_core_entities", ["Id", "Slug", "Name", "EntityId", "EntityTypeId"], [entity_id, slug, name, cid, "Category"])

    for bid, name, slug in BRANDS:
        add("t_vibecommerce_catalog_brands", ["Id", "Name", "Slug", "Description", "IsPublished", "IsDeleted"],
            [bid, name, slug, None, Bool(True), Bool(False)])
        entity_id += 1
        add("t_vibecommerce_core_entities", ["Id", "Slug", "Name", "EntityId", "EntityTypeId"], [entity_id, slug, name, bid, "Brand"])

    review_stats = {}
    for pid, rating, *_ in REVIEWS:
        count, total = review_stats.get(pid, (0, 0))
        review_stats[pid] = (count + 1, total + rating)

    product_cols = ["Id", "StockTrackingIsEnabled", "Name", "Slug", "MetaTitle", "MetaKeywords", "MetaDescription",
                    "IsPublished", "PublishedOn", "IsDeleted", "CreatedById", "CreatedOn", "LatestUpdatedOn",
                    "LatestUpdatedById", "ShortDescription", "Description", "Specification", "Price", "OldPrice",
                    "SpecialPrice", "SpecialPriceStart", "SpecialPriceEnd", "HasOptions", "IsVisibleIndividually",
                    "IsFeatured", "IsCallForPricing", "IsAllowToOrder", "StockQuantity", "Sku", "Gtin",
                    "NormalizedName", "DisplayOrder", "VendorId", "ThumbnailImageId", "ReviewsCount",
                    "RatingAverage", "BrandId", "TaxClassId"]
    pc_id = 0
    child_id = 100
    combo_id = 0
    option_value_id = 0
    link_id = 0

    def product_row(pid, name, slug, short, desc, spec, price, old, has_options, visible, featured, stock, sku,
                    normalized, order, thumb, count, rating, brand, published_on):
        return [pid, Bool(True), name, slug, None, None, None, Bool(True), published_on, Bool(False), ADMIN_ID, Ts(),
                Ts(), ADMIN_ID, short, desc, spec, Money(price), Money(old) if old else None, None, None, None,
                Bool(has_options), Bool(visible), Bool(featured), Bool(False), Bool(True), stock, sku, None,
                normalized, order, None, thumb, count, rating, brand, TAX_CLASS_ID]

    def stock_rows(pid, qty):
        add("t_vibecommerce_catalog_product_price_histories",
            ["Id", "ProductId", "CreatedById", "CreatedOn", "Price", "OldPrice", "SpecialPrice", "SpecialPriceStart",
             "SpecialPriceEnd"],
            [pid, pid, ADMIN_ID, Ts(), Money(PRICE[pid][0]), Money(PRICE[pid][1]) if PRICE[pid][1] else None,
             None, None, None])
        if qty:
            inventory.tracked.add(pid)  # stock itself comes from the inventory story (StockQuantity is set from it below)

    PRICE = {}
    for (pid, name, slug, img, cats, brand, price, old, featured, variants, pack, use, short, desc) in PRODUCTS:
        count, total = review_stats.get(pid, (0, 0))
        rating = Raw(f"{total / count:.1f}") if count else None
        spec = (f"<table><tbody><tr><td>Quy cách</td><td>{pack}</td></tr>"
                f"<tr><td>Cách dùng</td><td>{use}</td></tr></tbody></table>")
        short_html, desc_html = f"<p>{short}</p>", f"<p>{desc}</p>"
        PRICE[pid] = (price, old)
        # Parents with variants carry no stock themselves; each variant (child product) has its own.
        add("t_vibecommerce_catalog_products", product_cols, product_row(
            pid, name, slug, short_html, desc_html, spec, price, old, bool(variants), True, featured,
            0 if variants else 60, f"BS-{pid:03d}", None if variants else name.upper(), pid, media(img), count, rating,
            brand, Ts()))
        entity_id += 1
        add("t_vibecommerce_core_entities", ["Id", "Slug", "Name", "EntityId", "EntityTypeId"], [entity_id, slug, name, pid, "Product"])
        for cid in cats:
            pc_id += 1
            add("t_vibecommerce_catalog_product_categories", ["Id", "IsFeaturedProduct", "DisplayOrder", "CategoryId", "ProductId"],
                [pc_id, Bool(featured), 0, cid, pid])
        add("t_vibecommerce_catalog_product_media", ["Id", "ProductId", "MediaId", "DisplayOrder"], [pid, pid, media(img), 0])
        stock_rows(pid, 0 if variants else 60)

        if not variants:
            continue
        option_value_id += 1
        option_id, display_type, items = variants
        values = [{"Key": value, "Display": display} for value, display, _slug, _price in items]
        add("t_vibecommerce_catalog_product_option_values", ["Id", "OptionId", "ProductId", "Value", "DisplayType", "SortIndex"],
            [option_value_id, option_id, pid, Raw("@@JSON@@" + json_literal(values)), display_type, 0])
        for number, (value, _display, value_slug, value_price) in enumerate(items, start=1):
            child_id += 1
            assert VARIANTS[(pid, value)] == child_id
            PRICE[child_id] = (value_price or price, old)
            add("t_vibecommerce_catalog_products", product_cols, product_row(
                child_id, f"{name} {value}", f"{slug}-{value_slug}", short_html, desc_html, None, value_price or price, old,
                False, False, False, 25, f"BS-{pid:03d}-{number:02d}", value, 0, media(img), 0, None, None, Ts()))
            combo_id += 1
            add("t_vibecommerce_catalog_product_option_combinations", ["Id", "ProductId", "OptionId", "Value", "SortIndex"],
                [combo_id, child_id, option_id, value, 0])
            link_id += 1
            add("t_vibecommerce_catalog_product_links", ["Id", "ProductId", "LinkedProductId", "LinkType"], [link_id, pid, child_id, 1])  # 1 = Super (variation)
            stock_rows(child_id, 25)

    for pid, name, slug, img, cats, price, short, desc, parts in COMBOS:
        contents = "".join(f"<li>{units} × {PRODUCT_NAMES[c]}</li>" for c, units in parts)
        PRICE[pid] = (price, None)
        add("t_vibecommerce_catalog_products", product_cols, product_row(
            pid, name, slug, f"<p>{short}</p>", f"<p>{desc}</p>", f"<p>Trong combo:</p><ul>{contents}</ul>", price, None, False, True,
            False, 0, f"BS-{pid:03d}", name.upper(), pid, media(img), 0, None, None, Ts()))
        entity_id += 1
        add("t_vibecommerce_core_entities", ["Id", "Slug", "Name", "EntityId", "EntityTypeId"], [entity_id, slug, name, pid, "Product"])
        for cid in cats:
            pc_id += 1
            add("t_vibecommerce_catalog_product_categories", ["Id", "IsFeaturedProduct", "DisplayOrder", "CategoryId", "ProductId"],
                [pc_id, Bool(False), 0, cid, pid])
        add("t_vibecommerce_catalog_product_media", ["Id", "ProductId", "MediaId", "DisplayOrder"], [pid, pid, media(img), 0])
        stock_rows(pid, 0)
        inventory.combo(pid, parts)

    inventory_story(inventory)
    inventory.build()
    stock_column = product_cols.index("StockQuantity")
    for product in rows["t_vibecommerce_catalog_products"][1]:
        product[stock_column] = inventory.sellable(product[0])

    # Related products ("Phối cùng"): each product links to the next one in the same last category.
    by_cat = {}
    for p in PRODUCTS:
        by_cat.setdefault(p[4][-1], []).append(p[0])
    for ids in by_cat.values():
        for a, b in zip(ids, ids[1:] + ids[:1]):
            if a != b:
                link_id += 1
                add("t_vibecommerce_catalog_product_links", ["Id", "ProductId", "LinkedProductId", "LinkType"], [link_id, a, b, 2])  # 2 = Related (1 = Super/variation)

    page_entity = {}
    for pid, name, slug, body in PAGES:
        add("t_vibecommerce_cms_pages",
            ["Id", "Name", "Slug", "MetaTitle", "MetaKeywords", "MetaDescription", "IsPublished", "PublishedOn",
             "IsDeleted", "CreatedById", "CreatedOn", "LatestUpdatedOn", "LatestUpdatedById", "Body"],
            [pid, name, slug, None, None, None, Bool(True), None, Bool(False), ADMIN_ID, Ts(), Ts(), ADMIN_ID, body])
        entity_id += 1
        page_entity[pid] = entity_id
        add("t_vibecommerce_core_entities", ["Id", "Slug", "Name", "EntityId", "EntityTypeId"], [entity_id, slug, name, pid, "Page"])

    menu_cols = ["Id", "ParentId", "MenuId", "EntityId", "CustomLink", "Name", "DisplayOrder"]
    menu_id = 0
    for order, (cid, name, _slug, parent, _o) in enumerate(c for c in CATEGORIES if c[3] is None):
        menu_id += 1
        add("t_vibecommerce_cms_menu_items", menu_cols, [menu_id, None, 2, entity_for_category[cid], None, name, order])
    for order, (pid, name, _slug, _body) in enumerate(PAGES):
        menu_id += 1
        add("t_vibecommerce_cms_menu_items", menu_cols, [menu_id, None, 1, page_entity[pid], None, name, order])

    widget_cols = ["Id", "Name", "CreatedOn", "LatestUpdatedOn", "PublishStart", "PublishEnd", "WidgetId", "Data", "HtmlData"]
    placement_cols = ["Id", "WidgetInstanceId", "WidgetZoneId", "DisplayOrder"]  # a widget may sit in several zones

    def widget(wid, name, widget_type, zone, order, data):
        add("t_vibecommerce_core_widget_instances", widget_cols, [wid, name, Ts(), Ts(), Ts(), None, widget_type, data, None])
        add("t_vibecommerce_core_widget_placements", placement_cols, [wid, wid, zone, order])
    slides = [{"Image": f"beautystore-{img}.jpg", "ImageUrl": None, "Caption": cap, "SubCaption": sub,
               "LinkText": link, "TargetUrl": url} for img, cap, sub, link, url in CAROUSEL]
    widget(1, "Bộ sưu tập trang chủ", "CarouselWidget", 1, 0, Raw("@@JSON@@" + json_literal(slides)))
    for order, (wid, name, cat, number, order_by) in enumerate(PRODUCT_WIDGETS):
        data = {"NumberOfProducts": number, "CategoryId": cat, "OrderBy": order_by, "FeaturedOnly": False}
        widget(wid, name, "ProductWidget", 2, order, Raw("@@JSON@@" + json_literal(data)))

    for rid, (pid, rating, title, comment, reviewer) in enumerate(REVIEWS, start=1):
        add("t_vibecommerce_reviews_reviews",
            ["Id", "UserId", "Title", "Comment", "Rating", "ReviewerName", "Status", "CreatedOn", "EntityTypeId",
             "EntityId"],
            [rid, ADMIN_ID, title, comment, rating, reviewer, 5, Ts(), "Product", pid])

    return rows, inventory


INSERT_ORDER = [
    "t_vibecommerce_core_media", "t_vibecommerce_catalog_categories", "t_vibecommerce_catalog_brands", "t_vibecommerce_core_entities", "t_vibecommerce_catalog_products", "t_vibecommerce_catalog_product_categories",
    "t_vibecommerce_catalog_product_media", "t_vibecommerce_catalog_product_option_values", "t_vibecommerce_catalog_product_option_combinations", "t_vibecommerce_catalog_product_links",
    "t_vibecommerce_catalog_product_price_histories", *inv.INSERT_TABLES,
    "t_vibecommerce_cms_pages", "t_vibecommerce_cms_menu_items", "t_vibecommerce_core_widget_instances", "t_vibecommerce_core_widget_placements", "t_vibecommerce_reviews_reviews",
]


def emit(name, rows, inventory):
    d = DIALECTS[name]
    q, table = d["q"], d["table"]
    out = []

    for t in DELETE_ORDER:
        if t == "t_vibecommerce_catalog_categories":
            # Detach children first (self-referencing foreign key).
            out.append(f"UPDATE {table(t)} SET {q('ParentId')} = NULL;")
        if t == "t_vibecommerce_pos_tabs":
            # A merged tab points to the one it went into (self-referencing foreign key).
            out.append(f"UPDATE {table(t)} SET {q('MergedIntoTabId')} = NULL;")
        out.append(f"DELETE FROM {table(t)};")
    out.append(sample_translations.DELETE_CONTENT_TRANSLATIONS)
    # Suppliers and warehouses (the seeded warehouse 1 is kept and renamed; vendors' warehouses are left alone).
    out.extend(inventory.statements(q, table, lambda v: render(v, d, name)))

    for t in INSERT_ORDER:
        cols, values = rows[t]
        col_sql = ", ".join(q(c) for c in cols)
        lines = []
        for vals in values:
            rendered = []
            for v in vals:
                if isinstance(v, Raw) and v.startswith("@@JSON@@"):
                    rendered.append(f"{d['nstr']}'{v[len('@@JSON@@'):]}'")
                else:
                    rendered.append(render(v, d, name))
            stmt = f"INSERT INTO {table(t)} ({col_sql}) VALUES ({', '.join(rendered)})"
            lines.append(stmt + ";")
        out.extend(lines)
        # Rows are inserted with explicit ids: move the identity sequence past them.
        sequence = f"pg_get_serial_sequence('{table(t)}', 'Id')"
        out.append(f"SELECT pg_catalog.setval({sequence}, {max(v[0] for v in values)}, true);")

    # A shop sample sells at the counter: registers go back to the retail template (shifts and tabs are gone by now;
    # tables, kitchen stations and modifier groups stay as settings, unused by retail registers).
    out.append(f"UPDATE {table('t_vibecommerce_pos_registers')} SET {q('Template')} = 1;")

    # Prices are in VND.
    for key, value in (("Global.CurrencyCulture", "vi-VN"), ("Global.CurrencyDecimalPlace", "0")):
        stmt = f"UPDATE {table('t_vibecommerce_core_app_settings')} SET {q('Value')} = {d['nstr']}'{value}' WHERE {q('Id')} = {d['nstr']}'{key}'"
        out.append(stmt + ";")

    out.extend(sample_translations.NOTIFY_HOSTS)
    return "\n".join(out) + "\n"


def main():
    rows, inventory = build_rows()
    OUT.mkdir(parents=True, exist_ok=True)
    for name, d in DIALECTS.items():
        (OUT / d["file"]).write_text(emit(name, rows, inventory), encoding="utf-8")

    images_out = OUT / "Images"
    if images_out.exists():
        shutil.rmtree(images_out)
    shutil.copytree(IMAGES_SRC, images_out)
    for file, source in category_image_files().values():
        shutil.copyfile(IMAGES_SRC / source, images_out / file)

    lines = ["# Beauty Store sample images", "",
             "Photos from [StockSnap](https://stocksnap.io), [rawpixel](https://www.rawpixel.com) (CC0) and "
             "[Wikimedia Commons](https://commons.wikimedia.org), cropped and resized. Each one keeps its own licence "
             "(CC BY-SA images stay under the same licence). Authors and sources:", "",
             "| File | Author | Licence | Source |", "|---|---|---|---|"]

    def row(file, c, note=""):
        lines.append(f"| {file}{note} | {c['author']} | [{c['license']}]({c['licenseUrl']}) | {c['url']} |")

    for file, c in sorted(CREDITS.items()):
        row(file, c)
    for file, source in sorted(category_image_files().values()):
        row(file, CREDITS[source], f" (copy of {source})")
    (OUT / "CREDITS.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    sample_translations.write(OUT)
    print(f"wrote {OUT.relative_to(REPO)} ({len(PRODUCTS) + len(COMBOS)} products, {len(CREDITS) + len(CATEGORIES)} images, "
          f"{len(rows[inv.MOVEMENTS][1])} stock ledger rows)")


if __name__ == "__main__":
    main()
