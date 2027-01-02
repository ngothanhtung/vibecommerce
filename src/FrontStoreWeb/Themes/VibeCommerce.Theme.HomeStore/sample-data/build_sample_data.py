#!/usr/bin/env python3
"""
Generates the "HomeStore" sample data set (furniture, lamps and things for the home) for the SampleData module.

Output: src/Core/Modules/VibeCommerce.Module.SampleData/SampleContent/HomeStore/
  ResetToSampleData_Postgres.sql   one statement per line (PostgreSQL is the only supported database)
  CREDITS.md                       authors of the 3D models in the pictures
  Images/                          copied from ./images (rendered pictures, see image-credits.json)

Run: python3 src/FrontStoreWeb/Themes/VibeCommerce.Theme.HomeStore/sample-data/build_sample_data.py

Notes
- Shares its structure with the FashionStore script (copied, so each set can be regenerated on its own).
- The sofa and the armchair have a "Color" option (seeded ProductOption Id 1, shown as swatches), each fabric with its
  own photo; tables have a "Size" option (Id 2, a price per size). Each value is a child product
  (IsVisibleIndividually = false, NormalizedName = the value) linked to its parent with LinkType 1 (Super).
- Pictures are rendered from CC0 models (Poly Haven) in rooms painted in the theme's colours: walls celery, Webster
  green, powder blue, terracotta or linen.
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
OUT = REPO / "src/Core/Modules/VibeCommerce.Module.SampleData/SampleContent/HomeStore"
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
    (1, "Phòng khách", "phong-khach", None, 4),
    (2, "Bàn và ghế ngồi", "ban-va-ghe-ngoi", None, 3),
    (3, "Tủ và kệ", "tu-va-ke", None, 2),
    (4, "Đèn và trang trí", "den-va-trang-tri", None, 1),
    (5, "Sofa và ghế bành", "sofa-va-ghe-banh", 1, 1),
    (6, "Bàn trà và bàn góc", "ban-tra-va-ban-goc", 1, 0),
    (7, "Bàn ăn và bàn viết", "ban-an-va-ban-viet", 2, 1),
    (8, "Ghế và ghế đẩu", "ghe-va-ghe-dau", 2, 0),
    (9, "Đèn", "den", 4, 2),
    (10, "Bình, chậu và cây", "binh-chau-va-cay", 4, 1),
    (11, "Gối, giỏ và gương", "goi-gio-va-guong", 4, 0),
]

# Category thumbnails: a copy of one product photo per category, saved as homestore-category-<slug>.jpg with its own
# media row (the back office renames a category's media row when its image is replaced, and deleting a product image
# deletes the file, so neither may be shared with a product).
CATEGORY_IMAGES = {1: "sofa-linen", 2: "round-dining-table", 3: "tv-cabinet", 4: "vases", 5: "armchair-sage", 6: "oak-coffee-table", 7: "dining-table", 8: "dining-chair", 9: "globe-lamp", 10: "plant", 11: "mirror"}


def category_image_files():
    """Category id -> (thumbnail file name, source photo in ./images)."""
    return {cid: (f"homestore-category-{slug}.jpg", f"homestore-{CATEGORY_IMAGES[cid]}.jpg") for cid, _name, slug, *_ in CATEGORIES}


BRANDS = [
    (1, "Xưởng Tháng Ba", "xuong-thang-ba"),
    (2, "Nâu Da", "nau-da"),
    (3, "Gỗ Hiên Nhà", "go-hien-nha"),
    (4, "Đèn Chập Tối", "den-chap-toi"),
    (5, "Gốm Bến Sông", "gom-ben-song"),
]

FABRICS = [("Linen", "#d9cdb8", "linen", "linen"), ("Xanh Webster", "#60765f", "xanh-webster", "sage"),
           ("Xanh phấn", "#8fadc9", "xanh-phan", "powder"), ("Đất nung", "#b66a50", "dat-nung", "terracotta")]


def fabrics(photo):
    """Fabrics of a sofa or armchair: option "Color", each with a photo of the piece in that fabric."""
    return (COLOR_OPTION_ID, "color", [(name, code, slug, None, f"{photo}-{image}") for name, code, slug, image in FABRICS])


def sizes(*items):
    """Sizes of a table: option "Size", each with its own price."""
    return (SIZE_OPTION_ID, "text", [(name, name, slug, price, None) for name, slug, price in items])


# id, name, slug, image key, categories, brand, price, old price, featured, variants, size (W x D x H), material, short, description
PRODUCTS = [
    (1, "Sofa lưng uốn khung gỗ", "sofa-lung-uon-khung-go", "sofa-linen", [1, 5], 1, 14900000, None, True, fabrics("sofa"),
     "Rộng 157 x sâu 66 x cao 80 cm", "Khung gỗ sồi sơn nâu, vải bọc linen pha cotton, đệm mút D40",
     "Hai chỗ ngồi, lưng uốn ba nhịp, bốn màu vải.", "Chiếc sofa nhỏ cho căn hộ: ngồi vừa hai người, sâu 66 cm nên không chiếm lối đi. Khung gỗ lộ ra ở viền lưng và chân, vỏ đệm tháo được để giặt khô."),
    (2, "Ghế bành vải lưng tròn", "ghe-banh-vai-lung-tron", "armchair-linen", [1, 5], 1, 8900000, None, True, fabrics("armchair"),
     "Rộng 85 x sâu 77 x cao 107 cm", "Khung gỗ chạm tay, vải bọc linen pha cotton",
     "Lưng ôm tròn, tay ghế bọc đệm, bốn màu vải.", "Lưng ghế cao và ôm nên ngồi đọc sách lâu không mỏi vai. Đặt cạnh cửa sổ hoặc đối diện sofa đều hợp."),
    (3, "Ghế bành gỗ sồi đệm da", "ghe-banh-go-soi-dem-da", "oak-armchair", [1, 5], 2, 7600000, 8900000, True, None,
     "Rộng 82 x sâu 99 x cao 102 cm", "Gỗ sồi đặc, đệm da bò màu đen",
     "Khung gỗ thẳng, đệm da rời thay được.", "Khung gỗ sồi để lộ vân, đệm ngồi và tựa lưng rời nên dễ lau và thay khi cũ. Da sẽ bóng và mềm hơn theo năm tháng."),
    (4, "Ghế thư giãn xoay da nâu", "ghe-thu-gian-xoay-da-nau", "lounge-chair", [1, 5], 2, 12500000, None, True, None,
     "Rộng 101 x sâu 119 x cao 117 cm", "Vỏ gỗ ép uốn, da bò nâu, chân thép năm cánh",
     "Xoay tròn, ngả lưng, tựa đầu chần múi.", "Ghế ngả lưng kiểu giữa thế kỷ trước: vỏ gỗ uốn đỡ lưng, đệm da chần múi, chân thép xoay. Cần chừa khoảng 40 cm phía sau để ngả hết cỡ."),
    (5, "Ghế tựa bọc nhung xanh", "ghe-tua-boc-nhung-xanh", "velvet-chair", [1, 5], 1, 5400000, 6300000, False, None,
     "Rộng 67 x sâu 66 x cao 106 cm", "Gỗ dẻ gai, vải nhung xanh xám",
     "Dáng ghế cổ điển, nhỏ gọn cho góc phòng ngủ.", "Lưng thẳng, tay vịn gỗ cong, mặt nhung xanh xám không bắt bụi sáng. Vừa một góc phòng ngủ hoặc bàn trang điểm."),
    (6, "Đôn da kê chân", "don-da-ke-chan", "ottoman", [1, 5], 2, 3200000, None, False, None,
     "Rộng 88 x sâu 62 x cao 62 cm", "Da bò nâu đậm, chân gỗ",
     "Kê chân, thêm chỗ ngồi hoặc làm bàn khay.", "Ba tầng da may nổi, đệm đủ cứng để đặt khay trà. Cao ngang mặt ngồi của phần lớn sofa."),
    (7, "Ghế bập bênh gỗ", "ghe-bap-benh-go", "rocking-chair", [1, 5], 3, 4700000, None, False, None,
     "Rộng 71 x sâu 83 x cao 99 cm", "Gỗ tần bì sơn nâu đỏ",
     "Đu êm, tay vịn rộng, không cần đệm.", "Thanh bập bênh dài nên đu êm và không lật. Mặt ngồi khoét nhẹ theo dáng người, ngồi không đệm vẫn dễ chịu."),
    (8, "Bàn trà tròn chân thép", "ban-tra-tron-chan-thep", "round-coffee-table", [1, 6], 3, 4900000, None, True,
     sizes(("Ø 90 cm", "90-cm", 3900000), ("Ø 110 cm", "110-cm", 4400000), ("Ø 130 cm", "130-cm", 4900000)),
     "Cao 49 cm, mặt dày 4 cm", "Mặt gỗ sơn trắng, chân thép đen uốn cong",
     "Mặt tròn không góc nhọn, hợp nhà có trẻ nhỏ.", "Mặt bàn tròn sơn trắng lì trên ba chân thép uốn. Không có góc nhọn nên đi quanh dễ, hợp phòng khách hẹp."),
    (9, "Bàn trà mặt xi măng chân sồi", "ban-tra-mat-xi-mang-chan-soi", "oak-coffee-table", [1, 6], 3, 5300000, 6200000, True, None,
     "Dài 120 x rộng 60 x cao 39 cm", "Mặt xi măng mài phủ sáp, gỗ sồi đặc",
     "Xi măng mài khảm góc gỗ sồi.", "Hai góc gỗ sồi khảm vào mặt xi măng mài, chân khung chữ U. Dùng lót ly với đồ uống nóng hoặc có màu."),
    (10, "Bàn góc ba tầng", "ban-goc-ba-tang", "side-table", [1, 6], 3, 2100000, None, False, None,
     "Rộng 55 x sâu 45 x cao 55 cm", "Gỗ sồi đặc, lau dầu",
     "Cạnh sofa, đầu giường hay dưới cửa sổ.", "Hai tầng dưới để sách và khay, mặt trên vừa một cây đèn. Gỗ lau dầu nên vết xước nhẹ tự mờ khi lau lại."),
    (11, "Đôn cao kê chậu cây", "don-cao-ke-chau-cay", "plant-stand", [4, 10], 3, 1650000, None, False, None,
     "Đường kính 38 x cao 76 cm", "Gỗ gụ sơn bóng",
     "Nâng chậu cây lên ngang tầm mắt khi ngồi.", "Mặt tròn 38 cm, bốn chân cong và một tầng dưới. Chịu được chậu nặng 15 kg."),
    (12, "Bàn ăn tròn chân trụ", "ban-an-tron-chan-tru", "round-dining-table", [2, 7], 1, 9800000, None, True,
     sizes(("Ø 110 cm", "110-cm", 7900000), ("Ø 140 cm", "140-cm", 9800000)),
     "Cao 76 cm", "Gỗ gụ sơn bóng, chân tiện",
     "Một chân trụ ở giữa, ngồi mấy người cũng không vướng.", "Chân trụ tiện tròn đỡ mặt bàn từ giữa nên không ai bị vướng chân bàn. Cỡ 110 cm cho bốn người, 140 cm cho sáu người."),
    (13, "Bàn ăn gỗ chữ nhật", "ban-an-go-chu-nhat", "dining-table", [2, 7], 3, 6400000, 7500000, False,
     sizes(("120 x 70 cm", "120-x-70-cm", 6400000), ("160 x 80 cm", "160-x-80-cm", 8200000)),
     "Cao 75 cm", "Gỗ cao su ghép, sơn dầu",
     "Bàn bốn chân thẳng, ăn cơm hay làm việc đều được.", "Kiểu bàn bốn chân đơn giản, lắp trong mười phút bằng một chiếc lục giác có sẵn trong hộp."),
    (14, "Bàn viết chân thanh", "ban-viet-chan-thanh", "console", [2, 7], 3, 3900000, None, False, None,
     "Rộng 110 x sâu 53 x cao 74 cm", "Gỗ tần bì, mặt phủ veneer óc chó",
     "Gọn cho phòng ngủ, có giằng chân để gác.", "Sâu 53 cm, đủ cho máy tính xách tay và một cây đèn bàn. Thanh giằng dưới chân vừa chắc vừa để gác chân."),
    (15, "Ghế ăn lưng chần nút", "ghe-an-lung-chan-nut", "dining-chair", [2, 8], 2, 2300000, None, True, None,
     "Rộng 43 x sâu 58 x cao 97 cm", "Da tổng hợp nâu, chân gỗ sơn đen",
     "Lưng cao chần nút, lau bằng khăn ẩm.", "Lưng cao đỡ trọn vai, mặt da tổng hợp lau sạch bằng khăn ẩm. Hợp với bàn cao 74 đến 76 cm."),
    (16, "Ghế quầy mặt tròn", "ghe-quay-mat-tron", "bar-stool", [2, 8], 3, 1900000, None, False, None,
     "Đường kính 48 x cao 75 cm", "Gỗ sồi nhuộm nâu",
     "Cho quầy bếp cao 100 đến 110 cm.", "Mặt ngồi cao 65 cm, có vòng gác chân và một đoạn tựa thấp để không trượt ra sau."),
    (17, "Tủ tivi cửa lam gỗ", "tu-tivi-cua-lam-go", "tv-cabinet", [3], 1, 11800000, None, True, None,
     "Dài 244 x sâu 52 x cao 68 cm", "Gỗ óc chó, cửa lam gỗ sồi, chân thép",
     "Cửa lam trượt, sóng điều khiển đi qua được.", "Cửa lam gỗ cho tín hiệu điều khiển đi qua nên không cần mở tủ. Lưng tủ có ba lỗ luồn dây."),
    (18, "Kệ khung thép bốn ngăn kéo", "ke-khung-thep-bon-ngan-keo", "drawer-shelf", [3], 3, 8600000, 9900000, True, None,
     "Rộng 114 x sâu 49 x cao 188 cm", "Khung thép sơn đen, gỗ sồi",
     "Hai tầng mở ở trên, bốn ngăn kéo ở dưới.", "Đồ hay dùng để tầng trên, đồ muốn giấu cho vào ngăn kéo. Kèm vít bắt tường để tủ không đổ khi kéo nhiều ngăn."),
    (19, "Tủ sáu ngăn kéo tay đồng", "tu-sau-ngan-keo-tay-dong", "six-drawer", [3], 1, 10900000, None, False, None,
     "Rộng 140 x sâu 80 x cao 89 cm", "Gỗ sồi nhuộm mật ong, tay nắm đồng",
     "Ngăn sâu, tay nắm có khe cắm nhãn.", "Kiểu tủ hồ sơ cũ: sáu ngăn sâu, tay nắm đồng có khe cắm nhãn tên. Để quần áo ở phòng ngủ hay chén đĩa ở phòng ăn đều được."),
    (20, "Kệ chín ô", "ke-chin-o", "cube-shelf", [3], 3, 4200000, None, False, None,
     "Rộng 108 x sâu 37 x cao 156 cm", "Gỗ thông ghép, ba hộp vải xám",
     "Sách, cây và ba hộp kín ở tầng dưới.", "Chín ô vuông 33 cm, ba hộp kéo ở tầng dưới. Đặt giữa phòng làm vách ngăn cũng được vì hai mặt đều hoàn thiện."),
    (21, "Đèn thả quả cầu", "den-tha-qua-cau", "globe-lamp", [4, 9], 4, 1850000, None, True, None,
     "Đường kính 43 cm, dây dài tối đa 95 cm", "Thuỷ tinh trắng sữa, chụp kim loại mờ",
     "Ánh sáng tán đều, không chói mắt.", "Quả cầu thuỷ tinh trắng sữa cho ánh sáng đều trên bàn ăn. Treo cách mặt bàn 65 đến 75 cm; dùng bóng E27."),
    (22, "Đèn bàn tay gập màu cam", "den-ban-tay-gap-mau-cam", "desk-lamp", [4, 9], 4, 1250000, 1490000, True, None,
     "Tay dài 89 cm, chụp đường kính 17 cm", "Thép sơn tĩnh điện, lò xo thép",
     "Kẹp cạnh bàn, kéo tới đâu đứng tới đó.", "Đèn kẹp vào mép bàn dày đến 5 cm nên không chiếm chỗ. Tay gập có lò xo, giữ nguyên vị trí khi buông ra."),
    (23, "Bộ ba bình gốm trắng", "bo-ba-binh-gom-trang", "vases", [4, 10], 5, 980000, None, True, None,
     "Cao 40, 31 và 34 cm", "Gốm men trắng, nung 1.200 độ",
     "Ba dáng bình, cắm hoa hay để trống đều đẹp.", "Ba chiếc bình vuốt tay, men trắng trong. Lòng bình tráng men nên cắm nước không thấm."),
    (24, "Cây trầu bà trong chậu đất nung", "cay-trau-ba-trong-chau-dat-nung", "plant", [4, 10], 5, 450000, None, False, None,
     "Cao khoảng 63 cm, chậu đường kính 47 cm", "Cây thật, chậu đất nung",
     "Cây dễ sống, ưa chỗ sáng không có nắng gắt.", "Trầu bà lá tim lớn khoẻ trong nhà. Tưới khi mặt đất khô, khoảng một tuần một lần."),
    (25, "Giỏ mây có nắp", "gio-may-co-nap", "basket", [4, 11], 5, 390000, None, False, None,
     "Rộng 23 x sâu 22 x cao 22 cm", "Mây và tre đan tay",
     "Đựng len, đồ chơi hoặc dây sạc.", "Giỏ đan tay có nắp đậy kín và chân nhỏ nên đáy không ẩm. Mỗi chiếc đậm nhạt hơi khác nhau."),
    (26, "Gương vòm khung vàng", "guong-vom-khung-vang", "mirror", [4, 11], 5, 1750000, None, True, None,
     "Rộng 49 x cao 74 cm, dày 3 cm", "Gương bạc 5 mm, khung gỗ sơn nhũ vàng",
     "Treo đối diện cửa sổ để phòng sáng hơn.", "Gương vòm nhỏ cho lối vào hoặc trên tủ ngăn kéo. Có sẵn hai móc treo ở lưng, nặng 4 kg."),
    (27, "Cặp gối tựa zigzag", "cap-goi-tua-zigzag", "pillows", [4, 11], 5, 620000, 760000, False, None,
     "45 x 45 cm, hai chiếc", "Vỏ dệt cotton, ruột lông vũ nhân tạo",
     "Một mảng màu ấm cho chiếc sofa trơn.", "Hai gối dệt hoạ tiết zigzag cam và đỏ. Vỏ có khoá kéo giấu, giặt máy ở 30 độ."),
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
    (28, "Góc đọc sách", "goc-doc-sach", "combo-reading", [1], 10900000,
     "Ghế bành, bàn góc và một chậu cây, đủ cho góc cạnh cửa sổ.",
     "Ghế bành lưng tròn vải linen, bàn góc ba tầng và cây trầu bà trong chậu đất nung. Cần một góc rộng khoảng 160 x 110 cm.",
     [(VARIANTS[(2, "Linen")], 1), (10, 1), (24, 1)]),
    (29, "Bộ bàn ăn bốn ghế", "bo-ban-an-bon-ghe", "combo-dining", [2], 14900000,
     "Bàn gỗ 120 cm và bốn ghế lưng chần nút.",
     "Bàn ăn chữ nhật 120 x 70 cm và bốn ghế ăn lưng cao. Cả bộ cần khoảng trống 240 x 190 cm để kéo ghế thoải mái.",
     [(VARIANTS[(13, "120 x 70 cm")], 1), (15, 4)]),
]

# product id -> (rating, title, comment, reviewer)
REVIEWS = [
    (1, 5, "Vừa khít tường 1,8 m", "Đo theo số trên trang rồi đặt, mang qua cửa thang máy không vướng. Màu xanh Webster ngoài đời dịu hơn ảnh một chút.", "Hải Yến"),
    (15, 4, "Ngồi chắc", "Lưng cao, ngồi ăn lâu không mỏi. Lắp bốn ghế mất nửa tiếng.", "Quốc Bảo"),
    (21, 5, "Ánh sáng êm", "Treo trên bàn ăn, không chói, nhìn đồ ăn ngon hơn hẳn.", "Minh Châu"),
]

CAROUSEL = [  # image key, caption, sub caption, link text, target
    ("banner-living", "Phòng khách", "Sofa, ghế bành, bàn trà", "Xem phòng khách", "/phong-khach"),
    ("banner-reading", "Góc đọc sách", "Ghế êm, đèn và cây", "Xem ghế", "/sofa-va-ghe-banh"),
    ("banner-dining", "Phòng ăn", "Bàn tròn, ghế lưng cao", "Xem bàn ghế", "/ban-va-ghe-ngoi"),
    ("banner-storage", "Lối vào", "Tủ ngăn kéo, gương, bình gốm", "Xem tủ và kệ", "/tu-va-ke"),
]

PRODUCT_WIDGETS = [  # id, name, category id, number, order by
    (2, "Hàng mới về", None, 8, "Newest"),
    (3, "Đang giảm giá", None, 4, "Discount"),
    (4, "Sofa và ghế bành", 5, 4, "Newest"),
    (5, "Bàn và ghế ngồi", 2, 4, "Newest"),
]

PAGES = [  # id, name, slug, body
    (1, "Trung tâm hỗ trợ", "help-center",
     "<h1>Trung tâm hỗ trợ</h1><p>Hãy đo bức tường, cửa ra vào và thang máy trước khi đặt món lớn. Nếu chưa chắc món đồ có vừa không, gửi cửa hàng kích thước phòng, chúng tôi sẽ vẽ thử giúp bạn.</p><p>Cập nhật nội dung trang này trong phần quản trị.</p>"),
    (2, "Về Home Store", "about-us",
     "<h1>Về Home Store</h1><p>Home Store bán đồ nội thất bằng gỗ, linen và da của những xưởng nhỏ. Món nào cũng ghi đủ kích thước và chất liệu để bạn biết trước nó nằm vừa chỗ nào trong nhà.</p>"),
    (3, "Điều khoản sử dụng", "terms-of-use",
     "<h1>Điều khoản sử dụng</h1><p>Nội dung mẫu. Cập nhật điều khoản của cửa hàng bạn trong phần quản trị.</p>"),
]

# ---------------------------------------------------------------------------
# Inventory (replayed by theme-kit/sample_inventory.py: the ledger always adds up to the stocks)
# ---------------------------------------------------------------------------
PRODUCT_NAMES = {p[0]: p[1] for p in PRODUCTS} | {child: f"{next(p[1] for p in PRODUCTS if p[0] == pid)} {value}" for (pid, value), child in VARIANTS.items()}
PRICES = {p[0]: p[6] for p in PRODUCTS} | {VARIANTS[(p[0], value)]: price or p[6] for p in PRODUCTS if p[9] for value, _display, _slug, price, _image in p[9][2]}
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
    i.supplier(1, "NCC-TB", "Xưởng mộc Tháng Ba", "3702456781", "Trần Thị Hoa", "0274 351 4120", "xuong@thangba.example", "Khánh Bình, Tân Uyên, Bình Dương",
               "Đặt trước 20 ngày; công nợ 30 ngày.")
    i.supplier(2, "NCC-ND", "Công ty Da thuộc Nâu", "0318765432", "Phạm Gia Khánh", "0909 812 455", "order@nauda.example", "Lô B4, KCN Tân Tạo, Bình Tân, TP.HCM")
    i.supplier(3, "NCC-HN", "Công ty Gỗ Hiên Nhà", "0109876543", "Lâm Chí Thanh", "0938 220 167", "sales@hiennha.example", "Phú Nghĩa, Chương Mỹ, Hà Nội",
               "Giao nguyên kiện, kiểm góc thùng khi nhận.")
    i.supplier(4, "NCC-CT", "Xưởng đèn Chập Tối", "0319876543", "Huỳnh Văn Lộc", "028 3812 1234", "hello@chaptoi.example", "45/2 Tân Kỳ Tân Quý, Tân Phú, TP.HCM")
    i.supplier(5, "NCC-BS", "Hợp tác xã Gốm Bến Sông", "3701234567", "Đinh Thị Lụa", "0274 385 6677", None, "Lái Thiêu, Thuận An, Bình Dương")
    i.supplier(6, "NCC-KT", "Đại lý nội thất Kim Thoa", None, "Võ Văn Bảy", "0918 330 442", None, "Tân Phú, TP.HCM", "Ngừng hợp tác do giao trễ.", active=False)

    with_variants = [p[0] for p in PRODUCTS if p[9]]
    simple = [p[0] for p in PRODUCTS if not p[9]]

    # Opening balances when the ledger started (the closed showroom still had a few pieces then).
    for pid in variants_of(*with_variants):
        i.opening(HCM, pid, 8, cost(pid))
        i.opening(HN, pid, 4, cost(pid))
    for pid in simple:
        i.opening(HCM, pid, 14, cost(pid))
        i.opening(HN, pid, 7, cost(pid))
    for pid in [V[(1, "Linen")], V[(8, "Ø 110 cm")], 4]:
        i.opening(Q1, pid, 1, cost(pid, 0.95))

    D = inv
    i.document(1, D.DOC_RECEIPT, D.PURCHASE, HCM, D.Ago(50, 9), lines(variants_of(1, 2), 5, 1.05), supplier=1, reference="TB-1021",
               note="Sofa và ghế bành vải mới")
    i.document(2, D.DOC_RECEIPT, D.PURCHASE, HCM, D.Ago(46, 9), lines([3, 4, 6], 6) + lines([15], 40), supplier=2, reference="ND-0877")
    i.document(3, D.DOC_TRANSFER, D.TRANSFER, Q1, D.Ago(44, 16), out([V[(1, "Linen")], V[(8, "Ø 110 cm")], 4], 1), to_warehouse=HCM, received=D.Ago(43, 10),
               note="Đóng showroom Quận 1, chuyển hàng về kho tổng")
    i.document(4, D.DOC_RECEIPT, D.PURCHASE, HN, D.Ago(40, 9), lines([9, 10, 20], 6), supplier=3, reference="HN-0118")
    i.document(5, D.DOC_TRANSFER, D.TRANSFER, HCM, D.Ago(36, 14), out(variants_of(1), 2) + out([3, 10, 15, 21, 24], 4),
               to_warehouse=DN, received=D.Ago(35, 9), note="Hàng cho kho Đà Nẵng mở bán")
    i.document(6, D.DOC_RECEIPT, D.PURCHASE, HCM, D.Ago(34, 10), lines([21, 22], 20, 1.02), supplier=4, reference="CT-0456")
    i.document(7, D.DOC_ISSUE, D.DAMAGED, HCM, D.Ago(30, 17), [(23, 1, None, "Vỡ miệng bình khi vận chuyển"), (V[(13, "120 x 70 cm")], 1, None, "Nứt mép mặt bàn")],
               note="Kiểm hàng lỗi cuối tháng")
    i.document(8, D.DOC_ISSUE, D.RETURN_TO_SUPPLIER, HCM, D.Ago(27, 11), out([V[(2, "Đất nung")]], 2, "Vải lệch màu so với mẫu"), supplier=1)
    i.document(9, D.DOC_RECEIPT, D.PURCHASE, DN, D.Ago(24, 9), lines([23, 25, 26], 10, 1.1), supplier=5, reference="BS-0091",
               status=D.CANCELLED, cancelled=D.Ago(23, 8), cancel_reason="Sai đơn giá, đã lập lại phiếu PN000010")
    i.document(10, D.DOC_RECEIPT, D.PURCHASE, DN, D.Ago(23, 9), lines([23, 25, 26], 10), supplier=5, reference="BS-0091")
    i.document(11, D.DOC_ISSUE, D.GIFT, HN, D.Ago(20, 15), out([25], 2), note="Quà tặng khách đặt trọn phòng khách")
    i.document(12, D.DOC_ISSUE, D.INTERNAL_USE, HCM, D.Ago(16, 10), out([V[(1, "Xanh Webster")], 17], 1), note="Bày mẫu tại cửa hàng")
    i.document(13, D.DOC_ISSUE, D.DAMAGED, DN, D.Ago(14, 16), out([24], 1, "Cây héo"), note="Hàng lỗi phát hiện khi soạn đơn")
    i.document(14, D.DOC_RECEIPT, D.PURCHASE, HCM, D.Ago(12, 9), lines(variants_of(12, 13), 4, 1.1), supplier=3, reference="HN-0131",
               note="Giá gỗ tăng 10%")
    i.document(15, D.DOC_TRANSFER, D.TRANSFER, HCM, D.Ago(9, 14), out([V[(1, "Xanh phấn")], 5, 18], 2), to_warehouse=HN, received=D.Ago(8, 10))
    i.document(16, D.DOC_RECEIPT, D.OTHER_RECEIPT, HN, D.Ago(4, 10), lines([27], 5), status=D.CANCELLED, cancel_reason="Lập trùng phiếu")
    i.document(17, D.DOC_TRANSFER, D.TRANSFER, HCM, D.Ago(2, 15), out(variants_of(8), 1) + out([22], 4), to_warehouse=DN,
               status=D.IN_TRANSIT, note="Gửi chành xe, dự kiến tới sau 2 ngày")
    i.document(18, D.DOC_RECEIPT, D.PURCHASE, HCM, D.Ago(1, 9), lines([17, 19], 5, 1.05), supplier=1, reference="TB-1102", status=D.PENDING,
               note="Chờ QC kiểm hàng")
    i.document(19, D.DOC_ISSUE, D.DAMAGED, HCM, D.Ago(1, 17), out([27], 1, "Gối bị ố"), status=D.DRAFT)

    i.count(1, HN, D.Ago(18, 7), differences={V[(12, "Ø 110 cm")]: (-1, "Thiếu 1 bàn, nghi nhầm cỡ"), V[(12, "Ø 140 cm")]: (1, "Thừa 1 bàn"), 25: (-1, "Mất tem")},
            completed=D.Ago(18, 12), note="Kiểm kê định kỳ")
    i.count(2, HCM, D.Ago(6, 7), products=[4, 17, 19, *variants_of(1)], differences={19: (-1, "Gãy tay nắm, chuyển hàng lỗi")},
            completed=D.Ago(6, 10), note="Kiểm hàng giá trị cao")
    i.count(3, DN, D.Ago(1, 7), differences={10: (-1, None)}, uncounted=[23, 26], status=D.COUNTING, note="Đang đếm kho Đà Nẵng")

    # Reorder levels: a low-stock alert shows when what can be sold falls to the level.
    for pid in variants_of(*with_variants):
        i.min_quantity(HCM, pid, 3)
        i.min_quantity(HN, pid, 5 if pid == V[(2, "Đất nung")] else 2)  # one level above the stock: shows the alert
    for pid in simple:
        i.min_quantity(HCM, pid, 4)
        i.min_quantity(HN, pid, 2)
    for pid in [*variants_of(1), 3, 10, 15, 21, 24, 23, 25, 26]:
        i.min_quantity(DN, pid, 1)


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
        return media_ids[f"homestore-{key}.jpg"]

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
    for (pid, name, slug, img, cats, brand, price, old, featured, variants, size, material, short, desc) in PRODUCTS:
        count, total = review_stats.get(pid, (0, 0))
        rating = Raw(f"{total / count:.1f}") if count else None
        spec = (f"<table><tbody><tr><td>Kích thước</td><td>{size}</td></tr>"
                f"<tr><td>Chất liệu</td><td>{material}</td></tr></tbody></table>")
        short_html, desc_html = f"<p>{short}</p>", f"<p>{desc}</p>"
        PRICE[pid] = (price, old)
        # Parents with variants carry no stock themselves; each variant (child product) has its own.
        add("t_vibecommerce_catalog_products", product_cols, product_row(
            pid, name, slug, short_html, desc_html, spec, price, old, bool(variants), True, featured,
            0 if variants else 60, f"HS-{pid:03d}", None if variants else name.upper(), pid, media(img), count, rating,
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
        values = [{"Key": value, "Display": display} for value, display, _slug, _price, _image in items]
        add("t_vibecommerce_catalog_product_option_values", ["Id", "OptionId", "ProductId", "Value", "DisplayType", "SortIndex"],
            [option_value_id, option_id, pid, Raw("@@JSON@@" + json_literal(values)), display_type, 0])
        for number, (value, _display, value_slug, value_price, value_image) in enumerate(items, start=1):
            child_id += 1
            assert VARIANTS[(pid, value)] == child_id
            PRICE[child_id] = (value_price or price, old)
            add("t_vibecommerce_catalog_products", product_cols, product_row(
                child_id, f"{name} {value}", f"{slug}-{value_slug}", short_html, desc_html, None, value_price or price, old,
                False, False, False, 25, f"HS-{pid:03d}-{number:02d}", value, 0, media(value_image or img), 0, None, None, Ts()))
            combo_id += 1
            add("t_vibecommerce_catalog_product_option_combinations", ["Id", "ProductId", "OptionId", "Value", "SortIndex"],
                [combo_id, child_id, option_id, value, 0])
            if value_image:  # picking the value shows its own photo
                add("t_vibecommerce_catalog_product_media", ["Id", "ProductId", "MediaId", "DisplayOrder"], [child_id, child_id, media(value_image), 0])
            link_id += 1
            add("t_vibecommerce_catalog_product_links", ["Id", "ProductId", "LinkedProductId", "LinkType"], [link_id, pid, child_id, 1])  # 1 = Super (variation)
            stock_rows(child_id, 25)

    for pid, name, slug, img, cats, price, short, desc, parts in COMBOS:
        contents = "".join(f"<li>{units} × {PRODUCT_NAMES[c]}</li>" for c, units in parts)
        PRICE[pid] = (price, None)
        add("t_vibecommerce_catalog_products", product_cols, product_row(
            pid, name, slug, f"<p>{short}</p>", f"<p>{desc}</p>", f"<p>Trong combo:</p><ul>{contents}</ul>", price, None, False, True,
            False, 0, f"HS-{pid:03d}", name.upper(), pid, media(img), 0, None, None, Ts()))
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
    slides = [{"Image": f"homestore-{img}.jpg", "ImageUrl": None, "Caption": cap, "SubCaption": sub,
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

    lines = ["# Home Store sample images", "",
             "Pictures rendered with Bob for this theme (the theme's own `hero-*.webp` too). The furniture in them is from "
             "[Poly Haven](https://polyhaven.com), published under [CC0](https://creativecommons.org/publicdomain/zero/1.0/); "
             "fabrics were recoloured. No credit is required; the models and their authors:", "",
             "| File | Models |", "|---|---|"]

    def models(file):
        return ", ".join(f"[{m['name']}]({m['url']}) ({m['author']})" for m in CREDITS[file])

    for file in sorted(CREDITS):
        lines.append(f"| {file} | {models(file)} |")
    for file, source in sorted(category_image_files().values()):
        lines.append(f"| {file} (copy of {source}) | {models(source)} |")
    (OUT / "CREDITS.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    sample_translations.write(OUT)
    print(f"wrote {OUT.relative_to(REPO)} ({len(PRODUCTS) + len(COMBOS)} products, {len(CREDITS) + len(CATEGORIES)} images, "
          f"{len(rows[inv.MOVEMENTS][1])} stock ledger rows)")


if __name__ == "__main__":
    main()
