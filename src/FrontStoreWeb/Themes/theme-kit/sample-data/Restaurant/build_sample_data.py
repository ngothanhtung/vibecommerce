#!/usr/bin/env python3
"""
Generates the "Restaurant" sample data set (Quán Mộc, a Vietnamese restaurant) for the SampleData module.

Output: src/Core/Modules/VibeCommerce.Module.SampleData/SampleContent/Restaurant/
  ResetToSampleData_Postgres.sql   one statement per line (PostgreSQL is the only supported database)
  CREDITS.md                       Wikimedia Commons attribution (every photo is CC0, public domain, CC BY or CC BY-SA)
  Images/                          copied from ./images (cropped copies of the Commons photos, see commons-credits.json)

Run: python3 src/FrontStoreWeb/Themes/theme-kit/sample-data/Restaurant/build_sample_data.py

What the set holds besides the menu (products)
- Dishes are made to order: no stock tracking. Only bottled/canned drinks and coconuts are counted, so the inventory
  story (theme-kit/sample_inventory.py) is short.
- Portions are variants (option "Khẩu phần", added by name when missing: the seeded options 1 to 3 stay), one hidden
  child product per portion, linked with LinkType 1 (Super).
- Add-ons sold with a dish (extra beef, poached egg, tapioca pearls, hotpot greens) are hidden products in the
  "Món thêm" category, used as POS modifier options.
- Cash register restaurant settings: every register switches to the restaurant template (a register "QUAY01" on the
  kept warehouse is added when there is none), each gets three areas with tables, three kitchen stations route by
  category, seven modifier groups, and a 5% service charge for dine-in bills.

Notes
- SqlRepository runs every statement through EF Core ExecuteSqlRaw, which treats { } as format placeholders. Literal
  braces (widget and option JSON) are therefore doubled.
- Prices are in VND; the script also switches the store currency to vi-VN with 0 decimals.
"""
import json
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True  # no __pycache__ in the repo
sys.path.insert(0, str(HERE.parents[1]))
import sample_inventory as inv  # noqa: E402  (shared with the other sets: warehouses, documents, counts, ledger)
import sample_translations  # noqa: E402  (English, Japanese and Korean texts of the set)

REPO = HERE.parents[5]
OUT = REPO / "src/Core/Modules/VibeCommerce.Module.SampleData/SampleContent/Restaurant"
IMAGES_SRC = HERE / "images"
CREDITS = json.loads((HERE / "commons-credits.json").read_text(encoding="utf-8"))

ADMIN_ID = 10          # admin@vibecommerce.com (seeded)
TAX_CLASS_ID = 1       # Standard VAT (seeded)
TS = "2025-01-01T08:00:00+07:00"  # must be in the past: widgets use it as PublishStart
PORTION_OPTION = "Khẩu phần"

# ---------------------------------------------------------------------------
# Data
# ---------------------------------------------------------------------------
CATEGORIES = [
    # id, name, slug, parent, display order (CategoryMenuViewComponent sorts DESCENDING: higher shows first), in menu
    (1, "Khai vị", "khai-vi", None, 6, True),
    (2, "Món chính", "mon-chinh", None, 5, True),
    (3, "Cơm", "com", 2, 2, True),
    (4, "Bún & Phở", "bun-pho", 2, 1, True),
    (5, "Lẩu", "lau", 2, 0, True),
    (6, "Tráng miệng", "trang-mieng", None, 4, True),
    (7, "Đồ uống", "do-uong", None, 3, True),
    (8, "Cà phê & Trà", "ca-phe-tra", 7, 2, True),
    (9, "Nước ép & Sinh tố", "nuoc-ep-sinh-to", 7, 1, True),
    (10, "Bia & Nước ngọt", "bia-nuoc-ngot", 7, 0, True),
    (11, "Món thêm", "mon-them", None, 0, False),  # add-ons: on the register, not in the shop menu
]

# Category thumbnails: a copy of one product photo per category (own file and media row, see the GreenStore script).
CATEGORY_IMAGES = {1: "goi-cuon", 2: "bo-luc-lac", 3: "com-tam", 4: "pho", 5: "lau-thai", 6: "che", 7: "tra-dao", 8: "ca-phe-sua",
                   9: "sinh-to-bo", 10: "bia-tuoi", 11: "trung-chan"}


def category_image_files():
    """Category id -> (thumbnail file name, source photo in ./images)."""
    return {cid: (f"restaurant-category-{slug}.jpg", f"restaurant-{CATEGORY_IMAGES[cid]}.jpg") for cid, _name, slug, *_ in CATEGORIES}


# id, name, slug, image key, categories, price, old price, featured, tracked, short, description, portions [(value, price)]
# A dish with portions shows the lowest portion price; each portion is a hidden child product with its own price.
PRODUCTS = [
    (1, "Gỏi cuốn tôm thịt (2 cuốn)", "goi-cuon-tom-thit", "goi-cuon", [1], 45000, None, True, False,
     "Bánh tráng cuốn tôm, thịt ba chỉ, bún và rau thơm, chấm tương đậu phộng.",
     "Cuốn tại chỗ khi khách gọi để bánh tráng còn dẻo. Nước chấm tương đen xay cùng đậu phộng rang, ớt và tỏi.", None),
    (2, "Chả giò rế (6 cuốn)", "cha-gio-re", "cha-gio", [1], 55000, None, False, False,
     "Vỏ rế giòn rụm, nhân thịt heo, tôm, khoai môn.", "Chả giò cuốn bằng bánh tráng rế, chiên hai lần cho vỏ giòn lâu. Ăn kèm xà lách, rau thơm và nước mắm chua ngọt.", None),
    (3, "Nem nướng Nha Trang", "nem-nuong-nha-trang", "nem-nuong", [1], 65000, None, False, False,
     "Nem nướng than hồng, cuốn bánh tráng, rau sống và chả ram.", "Nem heo quết dai nướng trên than hồng, chấm nước sốt gan heo đậu phộng theo kiểu Nha Trang.", None),
    (4, "Gỏi đu đủ bò khô", "goi-du-du-bo-kho", "goi-du-du", [1], 55000, None, False, False,
     "Đu đủ bào giòn, bò khô, rau răm, đậu phộng.", "Đu đủ xanh bào sợi ngâm nước đá cho giòn, trộn bò khô, gan cháy, rau răm và nước trộn chua cay.", None),
    (5, "Bánh xèo miền Tây", "banh-xeo-mien-tay", "banh-xeo", [1], 75000, 85000, True, False,
     "Bánh xèo vỏ mỏng giòn, nhân tôm thịt giá đỗ, ăn kèm rau rừng.",
     "Bột gạo pha nước cốt dừa và nghệ, đổ chảo gang cho vỏ mỏng và giòn. Cuốn cải bẹ xanh, lá lốt, chấm nước mắm chua ngọt.", None),
    (6, "Cơm tấm sườn bì chả", "com-tam-suon-bi-cha", "com-tam", [3], 65000, None, True, False,
     "Sườn cốt lết nướng mật ong, bì, chả trứng, mỡ hành.", "Sườn ướp sả, mật ong, nướng than. Dọn kèm cơm tấm, bì heo, chả trứng hấp, đồ chua và nước mắm kẹo.", None),
    (7, "Cơm chiên hải sản", "com-chien-hai-san", "com-chien", [3], 75000, None, False, False,
     "Cơm chiên tơi hạt với tôm, mực, trứng và rau củ.", "Cơm nguội chiên lửa lớn cùng tôm, mực, trứng gà, đậu Hà Lan và cà rốt, nêm nước mắm và tiêu.", None),
    (8, "Cơm gà Hội An", "com-ga-hoi-an", "com-ga", [3], 65000, None, False, False,
     "Cơm nấu nước luộc gà, gà ta xé phay, rau răm, hành tây.", "Cơm vàng nấu bằng nước luộc gà và nghệ, dọn cùng gà ta luộc, gỏi hành tây rau răm và tương ớt Hội An.", None),
    (9, "Phở bò tái nạm", "pho-bo-tai-nam", "pho", [4], 65000, None, True, False,
     "Nước dùng hầm xương 12 tiếng, bò tái, nạm, bánh phở tươi.",
     "Xương bò hầm với quế, hồi, thảo quả, gừng và hành nướng. Tô đặc biệt có thêm gầu, gân và bò viên.",
     [("Tô thường", 65000), ("Tô đặc biệt", 85000)]),
    (10, "Bún chả Hà Nội", "bun-cha-ha-noi", "bun-cha", [4], 65000, None, False, False,
     "Chả viên và chả miếng nướng than, nước chấm chua ngọt, bún rối.",
     "Thịt nạc vai và ba chỉ ướp hành, nước mắm, nướng trên than hoa. Ăn kèm bún, rau sống, tỏi ớt và đu đủ ngâm.", None),
    (11, "Bún bò Huế", "bun-bo-hue", "bun-bo-hue", [4], 65000, None, False, False,
     "Nước dùng sả, mắm ruốc, giò heo, bắp bò, chả cua.", "Nước dùng đậm sả và mắm ruốc Huế, sợi bún to. Tô đặc biệt thêm giò heo và chả cua.",
     [("Tô thường", 65000), ("Tô đặc biệt", 85000)]),
    (12, "Bò lúc lắc", "bo-luc-lac", "bo-luc-lac", [2], 145000, None, True, False,
     "Thăn bò Úc xóc lửa lớn với tiêu đen, ớt chuông, hành tây.", "Thăn bò cắt hạt lựu, áp chảo thật nhanh để còn hồng bên trong. Dọn kèm xà lách xoong và muối tiêu chanh.", None),
    (13, "Cá kho tộ", "ca-kho-to", "ca-kho", [2], 125000, None, False, False,
     "Cá basa kho tộ đất với nước màu, tiêu và ớt.", "Kho liu riu trong tộ đất đến khi nước kho sánh lại, đậm đà ăn với cơm trắng.", None),
    (14, "Canh chua cá lóc", "canh-chua-ca-loc", "canh-chua", [2], 95000, None, False, False,
     "Canh chua me với cá lóc, thơm, cà chua, bạc hà, đậu bắp.", "Nồi canh chua kiểu Nam Bộ cho 2 đến 3 người, nêm me chua, rắc ngò om và tỏi phi.", None),
    (15, "Rau muống xào tỏi", "rau-muong-xao-toi", "rau-muong", [2], 55000, None, False, False,
     "Rau muống xào lửa lớn với tỏi phi, giữ màu xanh giòn.", "Món rau quen thuộc ăn kèm cơm, xào nhanh tay để rau giòn và không bị thâm.", None),
    (16, "Lẩu Thái hải sản", "lau-thai-hai-san", "lau-thai", [5], 299000, None, True, False,
     "Nước lẩu chua cay sả, lá chanh, tôm, mực, nghêu, cá.",
     "Nước lẩu nấu từ sả, riềng, lá chanh, ớt và nước cốt me. Kèm rau nhúng, nấm và bún. Nồi nhỏ cho 2 đến 3 người, nồi lớn cho 4 đến 5 người.",
     [("Nồi nhỏ", 299000), ("Nồi lớn", 459000)]),
    (17, "Lẩu gà lá é", "lau-ga-la-e", "lau-ga", [5], 259000, None, False, False,
     "Gà ta nấu lá é, măng chua, nấm, chấm muối ớt xanh.", "Đặc sản Đà Lạt: gà ta chặt miếng, nước lẩu thơm lá é, ăn kèm bún và muối ớt xanh.",
     [("Nồi nhỏ", 259000), ("Nồi lớn", 399000)]),
    (18, "Chè thập cẩm", "che-thap-cam", "che", [6], 35000, None, False, False,
     "Đậu đỏ, đậu xanh, thạch, trân châu, nước cốt dừa.", "Ly chè nhiều tầng với đậu, thạch rau câu, hạt lựu và nước cốt dừa, thêm đá bào.", None),
    (19, "Bánh flan caramen", "banh-flan-caramen", "flan", [6], 25000, None, False, False,
     "Flan trứng sữa mềm mịn, caramen đắng nhẹ.", "Hấp cách thủy mỗi sáng, ăn kèm đá bào và chút cà phê đen nếu thích.", None),
    (20, "Cà phê đen đá", "ca-phe-den-da", "ca-phe-den", [8], 29000, None, False, False,
     "Cà phê phin rang mộc, đậm và thơm.", "Robusta Buôn Ma Thuột pha phin, rót trên đá.", None),
    (21, "Cà phê sữa đá", "ca-phe-sua-da", "ca-phe-sua", [8], 35000, None, True, False,
     "Cà phê phin với sữa đặc, uống cùng đá.", "Phin đậm pha với sữa đặc, khuấy đều rồi rót lên ly đá đầy.", None),
    (22, "Bạc xỉu", "bac-xiu", "bac-xiu", [8], 39000, None, False, False,
     "Nhiều sữa, ít cà phê, béo nhẹ.", "Sữa tươi và sữa đặc với một chút cà phê phin, hợp với ai thích vị ngọt dịu.", None),
    (23, "Trà đào cam sả", "tra-dao-cam-sa", "tra-dao", [8], 45000, None, True, False,
     "Trà đen ủ lạnh, đào ngâm, cam vàng và sả đập dập.", "Trà đen ủ lạnh qua đêm, lắc cùng siro đào, cam vàng và sả. Ly lớn 700 ml.",
     [("Ly vừa", 45000), ("Ly lớn", 55000)]),
    (24, "Trà đá", "tra-da", "tra-da", [8], 5000, None, False, False, "Trà xanh pha loãng, uống cùng đá.", "Miễn phí thêm ly khi ăn tại quán.", None),
    (25, "Nước cam ép", "nuoc-cam-ep", "nuoc-cam", [9], 45000, None, False, False, "Cam sành vắt tại chỗ, không pha nước.", "Khoảng 4 trái cam cho một ly 350 ml.", None),
    (26, "Sinh tố bơ", "sinh-to-bo", "sinh-to-bo", [9], 55000, 60000, False, False,
     "Bơ sáp Đắk Lắk xay cùng sữa đặc và đá.", "Bơ sáp chín vừa xay mịn, béo ngậy, rưới thêm sữa đặc.", None),
    (27, "Nước dừa tươi (trái)", "nuoc-dua-tuoi", "nuoc-dua", [9], 35000, None, False, True,
     "Dừa xiêm Bến Tre ướp lạnh, uống nguyên trái.", "Mỗi trái khoảng 300 ml nước, có cùi dừa non.", None),
    (28, "Bia tươi (ly 500 ml)", "bia-tuoi", "bia-tuoi", [10], 35000, None, False, False, "Bia tươi rót từ bom, lạnh sẵn.", "Bom bia mới mỗi ngày, rót ly 500 ml.", None),
    (29, "Nước suối (chai 500 ml)", "nuoc-suoi", "nuoc-suoi", [10], 15000, None, False, True, "Nước khoáng đóng chai.", "Chai 500 ml ướp lạnh.", None),
    (30, "Nước ngọt lon (330 ml)", "nuoc-ngot-lon", "nuoc-ngot", [10], 20000, None, False, True, "Nước ngọt có ga, lon 330 ml.", "Lon ướp lạnh, có ly đá đi kèm.", None),
    # Add-ons (hidden from the shop listings, sold through the register's modifier groups or on their own)
    (31, "Thêm thịt bò", "them-thit-bo", "thit-bo", [11], 25000, None, False, False, "Một phần bò tái thái mỏng.", "Gọi thêm cho phở, bún hoặc lẩu.", None),
    (32, "Trứng chần", "trung-chan", "trung-chan", [11], 8000, None, False, False, "Một quả trứng gà chần.", "Gọi thêm cho phở hoặc bún.", None),
    (33, "Trân châu đen", "tran-chau-den", "tran-chau", [11], 10000, None, False, False, "Trân châu đường đen nấu mỗi sáng.", "Topping cho trà và sinh tố.", None),
    (34, "Rau nhúng thêm", "rau-nhung-them", "rau-nhung", [11], 30000, None, False, False, "Rổ rau nhúng lẩu: cải, rau muống, nấm.", "Gọi thêm cho các món lẩu.", None),
]
ADD_ONS = {31, 32, 33, 34}
FIRST_VARIANT_ID = 41

# product id -> (rating, title, comment, reviewer)
REVIEWS = [
    (9, 5, "Nước dùng ngọt thanh", "Phở đậm vị xương, bánh phở mềm. Tô đặc biệt rất đầy đặn.", "Hoàng Long"),
    (5, 5, "Bánh xèo giòn", "Vỏ bánh giòn lâu, rau rừng tươi. Cả nhà đều thích.", "Ngọc Trâm"),
    (21, 4, "Cà phê ngon", "Cà phê đậm, sữa vừa phải. Quán thoáng mát.", "Minh Khoa"),
    (16, 5, "Lẩu ngon", "Nồi lớn đủ cho 5 người ăn no, hải sản tươi.", "Thanh Tùng"),
]

CAROUSEL = [  # image key, caption, sub caption, link text, target
    ("banner-1", "Cơm nhà, vị quê", "Món Việt nấu mỗi ngày tại Quán Mộc", "Xem thực đơn", "/mon-chinh"),
    ("banner-2", "Bữa trưa nhanh, no lâu", "Cơm, bún, phở nấu trong ngày", "Xem cơm, bún, phở", "/bun-pho"),
    ("banner-3", "Đặt bàn cho nhóm", "Sân vườn và phòng riêng đến 12 khách", "Đặt bàn", "/dat-ban"),
]

PRODUCT_WIDGETS = [  # id, name, category id, number, order by, featured only
    (2, "Món được gọi nhiều", None, 8, "Newest", True),
    (3, "Ưu đãi hôm nay", None, 4, "Discount", False),
    (4, "Món chính", 2, 8, "Newest", False),
    (5, "Đồ uống", 7, 4, "Newest", False),
]

PAGES = [  # id, name, slug, body
    (1, "Trung tâm hỗ trợ", "help-center",
     "<h1>Trung tâm hỗ trợ</h1><p>Quán giao món trong bán kính 5 km từ 10 giờ đến 21 giờ. Món lẩu được giao kèm bếp và nồi, nhân viên sẽ đến lấy lại vào hôm sau.</p>"
     "<p>Cập nhật nội dung trang này trong phần quản trị.</p>"),
    (2, "Về Quán Mộc", "about-us",
     "<h1>Về Quán Mộc</h1><p>Quán Mộc nấu món Việt ba miền: phở và bún chả Hà Nội, bún bò Huế, cơm tấm và bánh xèo miền Tây. Nước dùng hầm mỗi sáng, rau mua trong ngày.</p>"
     "<p>Quán có 8 bàn trong nhà, 4 bàn sân vườn và 2 phòng riêng cho nhóm đến 12 khách.</p>"),
    (3, "Đặt bàn", "dat-ban",
     "<h1>Đặt bàn</h1><p>Gọi <strong>0909 000 123</strong> hoặc nhắn tin cho quán để giữ bàn. Phòng riêng cần đặt trước ít nhất một ngày.</p>"
     "<p>Giờ mở cửa: 9 giờ đến 22 giờ mỗi ngày.</p>"),
    (4, "Điều khoản sử dụng", "terms-of-use",
     "<h1>Điều khoản sử dụng</h1><p>Nội dung mẫu. Cập nhật điều khoản của quán trong phần quản trị.</p>"),
]

# ---------------------------------------------------------------------------
# Cash register: restaurant configuration
# ---------------------------------------------------------------------------
AREAS = [  # name, tables [(name, seats)]
    ("Trong nhà", [("B1", 4), ("B2", 4), ("B3", 4), ("B4", 4), ("B5", 2), ("B6", 2), ("B7", 6), ("B8", 6)]),
    ("Sân vườn", [("S1", 4), ("S2", 4), ("S3", 6), ("S4", 8)]),
    ("Phòng riêng", [("VIP1", 10), ("VIP2", 12)]),
]

STATIONS = [  # id, name, categories (subcategories follow their parent)
    (1, "Bếp nóng", [1, 2, 11]),
    (2, "Bếp lạnh & tráng miệng", [6]),
    (3, "Quầy pha chế", [7]),
]

MODIFIER_GROUPS = [  # id, name, min, max, categories, products, options [(name, add-on product id or None)]
    (1, "Độ cay", 1, 1, [5], [11], [("Không cay", None), ("Cay vừa", None), ("Cay nhiều", None)]),
    (2, "Gọi thêm", 0, 2, [], [9, 11], [("Thêm thịt bò", 31), ("Trứng chần", 32)]),
    (3, "Gọi thêm cho lẩu", 0, 2, [5], [], [("Rau nhúng thêm", 34), ("Thêm thịt bò", 31)]),
    (4, "Ghi chú bếp", 0, 3, [1, 2], [], [("Không hành", None), ("Không rau thơm", None), ("Ít mặn", None)]),
    (5, "Mức đường", 0, 1, [8, 9], [], [("Ít đường", None), ("Không đường", None), ("Nhiều đường", None)]),
    (6, "Đá", 0, 1, [8, 9], [], [("Ít đá", None), ("Không đá", None), ("Đá để riêng", None)]),
    (7, "Topping", 0, 2, [], [23, 26], [("Trân châu đen", 33)]),
]

POS_SETTINGS = [("Pos.ServiceChargePercent", "5"), ("Pos.ServiceChargeDineInOnly", "true")]

# ---------------------------------------------------------------------------
# Inventory (replayed by theme-kit/sample_inventory.py): only canned/bottled drinks and coconuts are counted
# ---------------------------------------------------------------------------
PRICES = {p[0]: p[5] for p in PRODUCTS}
STORE = 1  # the seeded warehouse, renamed
COCONUT, WATER, SODA = 27, 29, 30


def inventory_story(i):
    def cost(pid, factor=1.0):
        return unit_cost(PRICES[pid], factor)

    i.warehouse(STORE, "QUAN", "Kho quán", 1)
    #          id code      name                                          tax code      contact           phone           email                         address
    i.supplier(1, "NCC-GK", "Công ty TNHH Phân phối Nước giải khát Nam Sơn", "0315556677", "Lê Hoàng Nam", "028 3812 4455", "dathang@namson.example",
               "25 Cộng Hòa, Tân Bình, TP.HCM", "Giao thứ Hai và thứ Năm, đặt trước một ngày.")
    i.supplier(2, "NCC-DUA", "Vựa dừa Ba Tri", None, "Nguyễn Văn Út", "0918 334 210", None, "Ấp 3, Ba Tri, Bến Tre", "Dừa xiêm, giao hai ngày một lần.")

    i.opening(STORE, WATER, 96, cost(WATER, 0.4))
    i.opening(STORE, SODA, 120, cost(SODA, 0.45))
    i.opening(STORE, COCONUT, 40, cost(COCONUT, 0.4))

    D = inv
    i.document(1, D.DOC_RECEIPT, D.PURCHASE, STORE, D.Ago(21, 9), [(WATER, 96, cost(WATER, 0.4), None), (SODA, 96, cost(SODA, 0.45), None)],
               supplier=1, reference="NS-10422")
    i.document(2, D.DOC_RECEIPT, D.PURCHASE, STORE, D.Ago(14, 8), [(COCONUT, 60, cost(COCONUT, 0.42), None)], supplier=2, reference="Phiếu giao 0312")
    i.document(3, D.DOC_ISSUE, D.DAMAGED, STORE, D.Ago(11, 20), [(COCONUT, 5, None, "Dừa nứt, chua")], note="Kiểm tra cuối ngày")
    i.document(4, D.DOC_RECEIPT, D.PURCHASE, STORE, D.Ago(7, 9), [(SODA, 120, cost(SODA, 0.47), "Nhà phân phối tăng giá")], supplier=1,
               reference="NS-10587")
    i.document(5, D.DOC_ISSUE, D.INTERNAL_USE, STORE, D.Ago(5, 15), [(WATER, 24, None, None)], note="Nước uống cho nhân viên")
    i.document(6, D.DOC_RECEIPT, D.PURCHASE, STORE, D.Ago(3, 8), [(COCONUT, 50, cost(COCONUT, 0.42), None)], supplier=2, reference="Phiếu giao 0341")
    i.document(7, D.DOC_RECEIPT, D.PURCHASE, STORE, D.Ago(1, 10), [(WATER, 48, cost(WATER, 0.4), None)], supplier=1, reference="NS-10660",
               status=D.PENDING, note="Chờ quản lý duyệt")

    i.count(1, STORE, D.Ago(9, 7), differences={SODA: (-2, "Lon móp, bỏ"), COCONUT: (-1, None)}, completed=D.Ago(9, 8), note="Kiểm kê đầu tuần")

    i.min_quantity(STORE, WATER, 24)
    i.min_quantity(STORE, SODA, 48)
    i.min_quantity(STORE, COCONUT, 15)


# ---------------------------------------------------------------------------
# SQL rendering
# ---------------------------------------------------------------------------
DELETE_ORDER = [
    # Cash register history goes with the orders it points to; this set also replaces the restaurant settings
    # (tables, kitchen stations, modifier groups), which the retail sets leave alone.
    "t_vibecommerce_pos_sales", "t_vibecommerce_pos_kitchen_tickets", "t_vibecommerce_pos_tab_lines", "t_vibecommerce_pos_tabs",
    "t_vibecommerce_pos_cash_movements", "t_vibecommerce_pos_shifts",
    "t_vibecommerce_pos_tables", "t_vibecommerce_pos_table_areas", "t_vibecommerce_pos_kitchen_station_categories", "t_vibecommerce_pos_kitchen_stations",
    "t_vibecommerce_pos_modifier_group_categories", "t_vibecommerce_pos_modifier_group_products", "t_vibecommerce_pos_modifier_options",
    "t_vibecommerce_pos_modifier_groups",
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


def q(name):
    return f'"{name}"'


def table(name):
    return f'"{name}"'


def text(value):
    return "'" + str(value).replace("'", "''") + "'"


class Raw(str):
    """A value emitted verbatim."""


class Ts:
    """A DateTimeOffset value (the fixed sample timestamp)."""


class Bool:
    def __init__(self, v):
        self.v = v


class Money:
    def __init__(self, v):
        self.v = v


def unit_cost(price, factor=1.0):
    """Sample purchase cost: 60% of the selling price (times a factor), rounded to 100 VND."""
    return round(price * 0.6 * factor / 100) * 100


def render(value):
    if value is None:
        return "NULL"
    if isinstance(value, Raw):
        return value
    if isinstance(value, Bool):
        return "true" if value.v else "false"
    if isinstance(value, Money):
        return f"{value.v:.2f}"
    if isinstance(value, Ts):
        return "'" + TS.replace("T", " ") + "'"
    if isinstance(value, int):
        return str(value)
    return text(value)


def json_literal(obj):
    # Doubled braces: ExecuteSqlRaw treats { } as format placeholders.
    body = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    return Raw("'" + body.replace("{", "{{").replace("}", "}}").replace("'", "''") + "'")


PORTION_OPTION_ID = Raw(f"(SELECT {q('Id')} FROM {table('t_vibecommerce_catalog_product_options')} WHERE {q('Name')} = {text(PORTION_OPTION)})")


def build_rows():
    rows = {}  # table -> (columns, [values])

    def add(t, cols, values):
        rows.setdefault(t, (cols, []))[1].append(values)

    inventory = inv.Inventory(add, Raw, Bool, Ts(), ADMIN_ID)
    media_cols = ["Id", "Caption", "FileSize", "FileName", "MediaType"]  # MediaType 1 = Image

    media_ids = {}
    for i, file in enumerate(sorted(CREDITS), start=1):
        media_ids[file] = i
        add("t_vibecommerce_core_media", media_cols, [i, None, 0, file, 1])
    category_media = {}
    for cid, (file, _source) in category_image_files().items():
        category_media[cid] = media_ids[file] = len(media_ids) + 1
        add("t_vibecommerce_core_media", media_cols, [media_ids[file], None, 0, file, 1])

    def media(key):
        return media_ids[f"restaurant-{key}.jpg"]

    entity_cols = ["Id", "Slug", "Name", "EntityId", "EntityTypeId"]
    entity_id = 0
    entity_for_category = {}
    for cid, name, slug, parent, order, in_menu in CATEGORIES:
        add("t_vibecommerce_catalog_categories",
            ["Id", "Name", "Slug", "MetaTitle", "MetaKeywords", "MetaDescription", "Description", "DisplayOrder",
             "IsPublished", "IncludeInMenu", "IsDeleted", "ParentId", "ThumbnailImageId"],
            [cid, name, slug, None, None, None, None, order, Bool(True), Bool(in_menu), Bool(False), parent, category_media[cid]])
        entity_id += 1
        entity_for_category[cid] = entity_id
        add("t_vibecommerce_core_entities", entity_cols, [entity_id, slug, name, cid, "Category"])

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

    def product_row(pid, tracked, name, slug, short, desc, price, old, has_options, visible, featured, sku, normalized, order, image, reviews, rating):
        return [pid, Bool(tracked), name, slug, None, None, None, Bool(True), Ts(), Bool(False), ADMIN_ID, Ts(), Ts(),
                ADMIN_ID, f"<p>{short}</p>", f"<p>{desc}</p>", None, Money(price), Money(old) if old else None, None, None, None,
                Bool(has_options), Bool(visible), Bool(featured), Bool(False), Bool(True), 0, sku, None, normalized, order, None, image,
                reviews, rating, None, TAX_CLASS_ID]  # StockQuantity is set from the replayed ledger below

    def price_history(pid, price, old):
        add("t_vibecommerce_catalog_product_price_histories",
            ["Id", "ProductId", "CreatedById", "CreatedOn", "Price", "OldPrice", "SpecialPrice", "SpecialPriceStart", "SpecialPriceEnd"],
            [pid, pid, ADMIN_ID, Ts(), Money(price), Money(old) if old else None, None, None, None])

    pc_id = option_value_id = combination_id = link_id = 0
    child_id = FIRST_VARIANT_ID - 1
    for (pid, name, slug, img, cats, price, old, featured, tracked, short, desc, portions) in PRODUCTS:
        count, total = review_stats.get(pid, (0, 0))
        rating = Raw(f"{total / count:.1f}") if count else None
        add("t_vibecommerce_catalog_products", product_cols, product_row(
            pid, tracked, name, slug, short, desc, price, old, bool(portions), pid not in ADD_ONS, featured, f"QM-{pid:03d}",
            None if portions else name.upper(), pid, media(img), count, rating))
        entity_id += 1
        add("t_vibecommerce_core_entities", entity_cols, [entity_id, slug, name, pid, "Product"])
        for cid in cats:
            pc_id += 1
            add("t_vibecommerce_catalog_product_categories", ["Id", "IsFeaturedProduct", "DisplayOrder", "CategoryId", "ProductId"],
                [pc_id, Bool(featured), 0, cid, pid])
        add("t_vibecommerce_catalog_product_media", ["Id", "ProductId", "MediaId", "DisplayOrder"], [pid, pid, media(img), 0])
        price_history(pid, price, old)
        if tracked:
            inventory.tracked.add(pid)
        if not portions:
            continue

        option_value_id += 1
        add("t_vibecommerce_catalog_product_option_values", ["Id", "OptionId", "ProductId", "Value", "DisplayType", "SortIndex"],
            [option_value_id, PORTION_OPTION_ID, pid, json_literal([{"Key": v, "Display": v} for v, _p in portions]), "text", 0])
        for number, (value, portion_price) in enumerate(portions, start=1):
            child_id += 1
            add("t_vibecommerce_catalog_products", product_cols, product_row(
                child_id, False, f"{name} {value}", f"{slug}-{number}", short, desc, portion_price, None, False, False, False,
                f"QM-{pid:03d}-{number:02d}", value, 0, media(img), 0, None))
            price_history(child_id, portion_price, None)
            combination_id += 1
            add("t_vibecommerce_catalog_product_option_combinations", ["Id", "ProductId", "OptionId", "Value", "SortIndex"],
                [combination_id, child_id, PORTION_OPTION_ID, value, 0])
            link_id += 1
            add("t_vibecommerce_catalog_product_links", ["Id", "ProductId", "LinkedProductId", "LinkType"], [link_id, pid, child_id, 1])  # 1 = Super (variation)

    inventory_story(inventory)
    inventory.build()
    stock_column = product_cols.index("StockQuantity")
    for product in rows["t_vibecommerce_catalog_products"][1]:
        product[stock_column] = inventory.sellable(product[0])

    # Related products: each dish links to the next one in the same first category (add-ons excluded).
    by_cat = {}
    for p in PRODUCTS:
        if p[0] not in ADD_ONS:
            by_cat.setdefault(p[4][0], []).append(p[0])
    for ids in by_cat.values():
        for a, b in zip(ids, ids[1:] + ids[:1]):
            if a != b:
                link_id += 1
                add("t_vibecommerce_catalog_product_links", ["Id", "ProductId", "LinkedProductId", "LinkType"], [link_id, a, b, 2])  # 2 = Related

    page_entity = {}
    for pid, name, slug, body in PAGES:
        add("t_vibecommerce_cms_pages",
            ["Id", "Name", "Slug", "MetaTitle", "MetaKeywords", "MetaDescription", "IsPublished", "PublishedOn",
             "IsDeleted", "CreatedById", "CreatedOn", "LatestUpdatedOn", "LatestUpdatedById", "Body"],
            [pid, name, slug, None, None, None, Bool(True), None, Bool(False), ADMIN_ID, Ts(), Ts(), ADMIN_ID, body])
        entity_id += 1
        page_entity[pid] = entity_id
        add("t_vibecommerce_core_entities", entity_cols, [entity_id, slug, name, pid, "Page"])

    menu_cols = ["Id", "ParentId", "MenuId", "EntityId", "CustomLink", "Name", "DisplayOrder"]
    menu_id = 0
    for order, (cid, name, *_rest) in enumerate(c for c in CATEGORIES if c[3] is None and c[5]):
        menu_id += 1
        add("t_vibecommerce_cms_menu_items", menu_cols, [menu_id, None, 2, entity_for_category[cid], None, name, order])  # 2 = categories menu
    for order, (pid, name, _slug, _body) in enumerate(PAGES):
        menu_id += 1
        add("t_vibecommerce_cms_menu_items", menu_cols, [menu_id, None, 1, page_entity[pid], None, name, order])  # 1 = pages menu

    widget_cols = ["Id", "Name", "CreatedOn", "LatestUpdatedOn", "PublishStart", "PublishEnd", "WidgetId", "Data", "HtmlData"]
    placement_cols = ["Id", "WidgetInstanceId", "WidgetZoneId", "DisplayOrder"]

    def widget(wid, name, widget_type, zone, order, data):
        add("t_vibecommerce_core_widget_instances", widget_cols, [wid, name, Ts(), Ts(), Ts(), None, widget_type, data, None])
        add("t_vibecommerce_core_widget_placements", placement_cols, [wid, wid, zone, order])

    slides = [{"Image": f"restaurant-{img}.jpg", "ImageUrl": None, "Caption": cap, "SubCaption": sub, "LinkText": link, "TargetUrl": url}
              for img, cap, sub, link, url in CAROUSEL]
    widget(1, "Banner trang chủ", "CarouselWidget", 1, 0, json_literal(slides))
    for order, (wid, name, cat, number, order_by, featured_only) in enumerate(PRODUCT_WIDGETS):
        data = {"NumberOfProducts": number, "CategoryId": cat, "OrderBy": order_by, "FeaturedOnly": featured_only}
        widget(wid, name, "ProductWidget", 2, order, json_literal(data))

    for rid, (pid, rating, title, comment, reviewer) in enumerate(REVIEWS, start=1):
        add("t_vibecommerce_reviews_reviews",
            ["Id", "UserId", "Title", "Comment", "Rating", "ReviewerName", "Status", "CreatedOn", "EntityTypeId", "EntityId"],
            [rid, ADMIN_ID, title, comment, rating, reviewer, 5, Ts(), "Product", pid])

    # Cash register restaurant settings (registers and tables are per store: see register_statements)
    link = 0
    for sid, name, cats in STATIONS:
        add("t_vibecommerce_pos_kitchen_stations", ["Id", "Name", "DisplayOrder"], [sid, name, sid - 1])
        for cid in cats:
            link += 1
            add("t_vibecommerce_pos_kitchen_station_categories", ["Id", "StationId", "CategoryId"], [link, sid, cid])
    option_id = group_category = group_product = 0
    for gid, name, low, high, cats, products, options in MODIFIER_GROUPS:
        add("t_vibecommerce_pos_modifier_groups", ["Id", "Name", "MinSelect", "MaxSelect", "DisplayOrder"], [gid, name, low, high, gid - 1])
        for order, (option, product) in enumerate(options):
            option_id += 1
            add("t_vibecommerce_pos_modifier_options", ["Id", "GroupId", "Name", "ProductId", "DisplayOrder"], [option_id, gid, option, product, order])
        for cid in cats:
            group_category += 1
            add("t_vibecommerce_pos_modifier_group_categories", ["Id", "GroupId", "CategoryId"], [group_category, gid, cid])
        for pid in products:
            group_product += 1
            add("t_vibecommerce_pos_modifier_group_products", ["Id", "GroupId", "ProductId"], [group_product, gid, pid])

    return rows, inventory


INSERT_ORDER = [
    "t_vibecommerce_core_media", "t_vibecommerce_catalog_categories", "t_vibecommerce_core_entities", "t_vibecommerce_catalog_products",
    "t_vibecommerce_catalog_product_categories", "t_vibecommerce_catalog_product_media", "t_vibecommerce_catalog_product_option_values",
    "t_vibecommerce_catalog_product_option_combinations", "t_vibecommerce_catalog_product_links", "t_vibecommerce_catalog_product_price_histories",
    *inv.INSERT_TABLES,
    "t_vibecommerce_cms_pages", "t_vibecommerce_cms_menu_items", "t_vibecommerce_core_widget_instances", "t_vibecommerce_core_widget_placements",
    "t_vibecommerce_reviews_reviews",
    "t_vibecommerce_pos_kitchen_stations", "t_vibecommerce_pos_kitchen_station_categories", "t_vibecommerce_pos_modifier_groups",
    "t_vibecommerce_pos_modifier_options", "t_vibecommerce_pos_modifier_group_categories", "t_vibecommerce_pos_modifier_group_products",
]


def portion_option_statements():
    """The portion option is looked up by name (options are settings the reset keeps); explicit id: the seeded
    options were inserted with theirs, so the identity sequence may still be behind them."""
    options = table("t_vibecommerce_catalog_product_options")
    return [
        f"INSERT INTO {options} ({q('Id')}, {q('Name')}) SELECT (SELECT COALESCE(MAX({q('Id')}), 0) + 1 FROM {options}), {text(PORTION_OPTION)} "
        f"WHERE NOT EXISTS (SELECT 1 FROM {options} WHERE {q('Name')} = {text(PORTION_OPTION)});",
        f"SELECT pg_catalog.setval(pg_get_serial_sequence('{options}', 'Id'), (SELECT MAX({q('Id')}) FROM {options}), true);",
    ]


def register_statements():
    """Every register switches to the restaurant template (shifts and tabs are gone by now) and gets the same floor;
    a store without a register gets one on the kept warehouse."""
    registers, areas, tables = (table(f"t_vibecommerce_pos_{t}") for t in ("registers", "table_areas", "tables"))
    out = [
        f"INSERT INTO {registers} ({q('Name')}, {q('Code')}, {q('WarehouseId')}, {q('IsActive')}, {q('CreatedOn')}, {q('LatestUpdatedOn')}, {q('Template')}) "
        f"SELECT 'Quầy thu ngân', 'QUAY01', 1, true, now(), now(), 2 WHERE NOT EXISTS (SELECT 1 FROM {registers});",
        f"UPDATE {registers} SET {q('Template')} = 2, {q('LatestUpdatedOn')} = now();",
    ]
    for order, (area, seats) in enumerate(AREAS):
        values = ", ".join(f"({text(name)}, {n}, {i})" for i, (name, n) in enumerate(seats))
        out.append(
            f"WITH a AS (INSERT INTO {areas} ({q('RegisterId')}, {q('Name')}, {q('DisplayOrder')}) SELECT {q('Id')}, {text(area)}, {order} FROM {registers} "
            f"RETURNING {q('Id')}, {q('RegisterId')}) "
            f"INSERT INTO {tables} ({q('RegisterId')}, {q('AreaId')}, {q('Name')}, {q('Seats')}, {q('DisplayOrder')}, {q('IsActive')}) "
            f"SELECT a.{q('RegisterId')}, a.{q('Id')}, t.name, t.seats, t.position, true FROM a CROSS JOIN (VALUES {values}) AS t(name, seats, position);")
    return out


def emit(rows, inventory):
    out = []
    for t in DELETE_ORDER:
        if t == "t_vibecommerce_catalog_categories":
            out.append(f"UPDATE {table(t)} SET {q('ParentId')} = NULL;")  # self-referencing foreign key
        if t == "t_vibecommerce_pos_tabs":
            out.append(f"UPDATE {table(t)} SET {q('MergedIntoTabId')} = NULL;")  # a merged tab points to the one it went into
        out.append(f"DELETE FROM {table(t)};")
    out.append(sample_translations.DELETE_CONTENT_TRANSLATIONS)
    # Suppliers and warehouses (the seeded warehouse 1 is kept and renamed; vendors' warehouses are left alone).
    out.extend(inventory.statements(q, table, render))
    out.extend(portion_option_statements())

    for t in INSERT_ORDER:
        if t not in rows:
            continue  # e.g. no combos in this set
        cols, values = rows[t]
        col_sql = ", ".join(q(c) for c in cols)
        for vals in values:
            out.append(f"INSERT INTO {table(t)} ({col_sql}) VALUES ({', '.join(render(v) for v in vals)});")
        # Rows are inserted with explicit ids: move the identity sequence past them.
        out.append(f"SELECT pg_catalog.setval(pg_get_serial_sequence('{table(t)}', 'Id'), {max(v[0] for v in values)}, true);")

    out.extend(register_statements())
    settings = table("t_vibecommerce_core_app_settings")
    for key, value in [("Global.CurrencyCulture", "vi-VN"), ("Global.CurrencyDecimalPlace", "0"), *POS_SETTINGS]:
        out.append(f"UPDATE {settings} SET {q('Value')} = {text(value)} WHERE {q('Id')} = {text(key)};")
    out.extend(sample_translations.NOTIFY_HOSTS)
    return "\n".join(out) + "\n"


def main():
    rows, inventory = build_rows()
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "ResetToSampleData_Postgres.sql").write_text(emit(rows, inventory), encoding="utf-8")

    images_out = OUT / "Images"
    if images_out.exists():
        shutil.rmtree(images_out)
    shutil.copytree(IMAGES_SRC, images_out)
    copies = sorted(category_image_files().values())
    for file, source in copies:
        shutil.copyfile(IMAGES_SRC / source, images_out / file)

    lines = ["# Restaurant sample images", "",
             "Photos from [Wikimedia Commons](https://commons.wikimedia.org), cropped and resized. Each one keeps its own licence "
             "(CC0, public domain, CC BY or CC BY-SA; CC BY-SA images stay under the same licence). Authors and sources:", "",
             "| File | Author | Licence | Source |", "|---|---|---|---|"]

    def row(file, c, note=""):
        author = c["author"].replace("|", "/")
        lines.append(f"| {file}{note} | {author} | {c['license']} | {c['url']} |")

    for file, c in CREDITS.items():
        row(file, c)
    for file, source in copies:
        row(file, CREDITS[source], f" (copy of {source})")
    (OUT / "CREDITS.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    sample_translations.write(OUT)
    print(f"wrote {OUT.relative_to(REPO)} ({len(PRODUCTS)} products + variants, {len(CREDITS) + len(copies)} images, "
          f"{len(rows[inv.MOVEMENTS][1])} stock ledger rows)")


if __name__ == "__main__":
    main()
