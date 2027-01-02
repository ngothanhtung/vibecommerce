#!/usr/bin/env python3
"""
Generates the "ElectroStore" sample data set (cooling, laundry, kitchen appliances and electronics) for the SampleData module.

Output: src/Core/Modules/VibeCommerce.Module.SampleData/SampleContent/ElectroStore/
  ResetToSampleData_Postgres.sql   one statement per line (PostgreSQL is the only supported database)
  CREDITS.md                       where the pictures come from
  Images/                          copied from ./images (rendered pictures)

Run: python3 src/FrontStoreWeb/Themes/VibeCommerce.Theme.ElectroStore/sample-data/build_sample_data.py

Notes
- Shares its structure with the FashionStore script (copied, so each set can be regenerated on its own).
- The mini fridge, the kettle and the Bluetooth speaker have a "Color" option (seeded ProductOption Id 1, shown as
  swatches), each color with its own photo; the washing machine and the TV have a "Size" option (Id 2, a price per
  size). Each value is a child product (IsVisibleIndividually = false, NormalizedName = the value) linked to its parent
  with LinkType 1 (Super).
- The room slider of the theme's hero looks for "9000 BTU", "12000 BTU", "18000 BTU" and "24000 BTU" in product names:
  keep the figures written like that in every language.
- Pictures show appliances modelled for this theme (no real brand) on the flat colours of its palette.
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
OUT = REPO / "src/Core/Modules/VibeCommerce.Module.SampleData/SampleContent/ElectroStore"
IMAGES_SRC = HERE / "images"
IMAGES = sorted(path.name for path in IMAGES_SRC.glob("*.jpg"))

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
    (1, "Điện lạnh", "dien-lanh", None, 5),
    (2, "Giặt và dọn nhà", "giat-va-don-nha", None, 4),
    (3, "Nhà bếp", "nha-bep", None, 3),
    (4, "Tivi và âm thanh", "tivi-va-am-thanh", None, 2),
    (5, "Điện thoại và laptop", "dien-thoai-va-laptop", None, 1),
    (6, "Máy lạnh", "may-lanh", 1, 2),
    (7, "Tủ lạnh và tủ đông", "tu-lanh-va-tu-dong", 1, 1),
    (8, "Quạt và lọc khí", "quat-va-loc-khi", 1, 0),
    (9, "Giặt, sấy và ủi", "giat-say-va-ui", 2, 1),
    (10, "Máy hút bụi", "may-hut-bui", 2, 0),
    (11, "Tivi", "tivi", 4, 1),
    (12, "Loa và tai nghe", "loa-va-tai-nghe", 4, 0),
]

# Category thumbnails: a copy of one product photo per category, saved as electrostore-category-<slug>.jpg with its own
# media row (the back office renames a category's media row when its image is replaced, and deleting a product image
# deletes the file, so neither may be shared with a product).
CATEGORY_IMAGES = {1: "ac-12", 2: "washer", 3: "rice-cooker", 4: "tv", 5: "laptop", 6: "ac-18", 7: "fridge-four-door", 8: "fan", 9: "dryer", 10: "stick", 11: "combo-film", 12: "headphones"}


def category_image_files():
    """Category id -> (thumbnail file name, source photo in ./images)."""
    return {cid: (f"electrostore-category-{slug}.jpg", f"electrostore-{CATEGORY_IMAGES[cid]}.jpg") for cid, _name, slug, *_ in CATEGORIES}


BRANDS = [
    (1, "Gió Nam", "gio-nam"),
    (2, "Bắc Cực", "bac-cuc"),
    (3, "Nhà Sạch", "nha-sach"),
    (4, "Bếp Vui", "bep-vui"),
    (5, "Sóng Xanh", "song-xanh"),
]

COLORS = {"cream": ("Trắng kem", "#f6eee4", "trang-kem"), "blue": ("Xanh dương", "#3b66d1", "xanh-duong"),
          "orange": ("Cam cháy", "#e0692e", "cam-chay"), "navy": ("Xanh đen", "#1b2742", "xanh-den")}


def colors(photo, *keys):
    """Colors of an appliance: option "Color", each with its own photo."""
    return (COLOR_OPTION_ID, "color", [(COLORS[key][0], COLORS[key][1], COLORS[key][2], None, f"{photo}-{key}") for key in keys])


def sizes(*items):
    """Sizes of an appliance: option "Size", each with its own price."""
    return (SIZE_OPTION_ID, "text", [(name, name, slug, price, None) for name, slug, price in items])


def box(width, depth, height):
    return ("Kích thước", f"Rộng {width} x sâu {depth} x cao {height} cm")


def warranty(months):
    return ("Bảo hành", f"{months} tháng")


# id, name, slug, image key, categories, brand, price, old price, featured, variants, specifications, short, description
PRODUCTS = [
    (1, "Máy lạnh Inverter 9000 BTU", "may-lanh-inverter-9000-btu", "ac-9", [1, 6], 1, 7490000, 8900000, True, None,
     [("Phòng phù hợp", "Đến 15 m²"), ("Công suất điện", "800 W"), ("Độ ồn", "19 dB"), box(78, 22, 30), warranty(24)],
     "Cho phòng ngủ đến 15 m².", "Máy nén biến tần giữ nhiệt độ đều nên không bật tắt liên tục, đỡ tốn điện và đỡ ồn. Chế độ ngủ tự tăng dần nhiệt độ về sáng."),
    (2, "Máy lạnh Inverter 12000 BTU", "may-lanh-inverter-12000-btu", "ac-12", [1, 6], 1, 9290000, None, True, None,
     [("Phòng phù hợp", "Đến 20 m²"), ("Công suất điện", "1050 W"), ("Độ ồn", "20 dB"), box(90, 22, 30), warranty(24)],
     "Cho phòng ngủ lớn hoặc phòng làm việc đến 20 m².", "Cánh gió đảo bốn hướng, không thổi thẳng vào người. Lưới lọc tháo ra rửa bằng nước, hai tuần một lần là đủ."),
    (3, "Máy lạnh Inverter 18000 BTU", "may-lanh-inverter-18000-btu", "ac-18", [1, 6], 1, 14900000, None, True, None,
     [("Phòng phù hợp", "Đến 30 m²"), ("Công suất điện", "1550 W"), ("Độ ồn", "24 dB"), box(106, 22, 30), warranty(24)],
     "Cho phòng khách đến 30 m².", "Luồng gió xa 12 m, mát đều cả phòng khách liền bếp. Nên dùng đường điện riêng và aptomat 20 A."),
    (4, "Máy lạnh tủ đứng 24000 BTU", "may-lanh-tu-dung-24000-btu", "ac-tower", [1, 6], 1, 24900000, None, False, None,
     [("Phòng phù hợp", "Đến 40 m²"), ("Công suất điện", "2100 W"), ("Độ ồn", "32 dB"), box(50, 34, 174), warranty(24)],
     "Cho phòng khách lớn, quán nhỏ đến 40 m².", "Đặt ở góc phòng, không cần khoan treo lên tường. Gió thổi từ độ cao 1,5 m nên không lạnh chân."),
    (5, "Máy lạnh di động 9000 BTU", "may-lanh-di-dong-9000-btu", "ac-portable", [1, 6], 1, 6900000, 7900000, False, None,
     [("Phòng phù hợp", "Đến 15 m²"), ("Công suất điện", "1000 W"), ("Độ ồn", "52 dB"), box(42, 36, 71), warranty(12)],
     "Đẩy từ phòng này sang phòng khác, hợp nhà thuê.", "Không cần khoan tường: ống xả nóng gài vào khe cửa sổ bằng tấm chắn có sẵn. Bốn bánh xe khoá được."),
    (6, "Tủ lạnh hai cửa 260 lít", "tu-lanh-hai-cua-260-lit", "fridge-two-door", [1, 7], 2, 7900000, None, True, None,
     [("Dung tích", "260 l"), ("Điện năng tiêu thụ", "290 kWh/năm"), ("Độ ồn", "38 dB"), box(60, 62, 164), warranty(24)],
     "Ngăn đá trên, đủ cho gia đình ba đến bốn người.", "Khay kính chịu lực 100 kg, ngăn rau chỉnh được độ ẩm. Cần chừa 5 cm mỗi bên để tủ thoát nhiệt."),
    (7, "Tủ lạnh bốn cửa 500 lít", "tu-lanh-bon-cua-500-lit", "fridge-four-door", [1, 7], 2, 22900000, 26900000, True, None,
     [("Dung tích", "500 l"), ("Điện năng tiêu thụ", "410 kWh/năm"), ("Độ ồn", "36 dB"), box(91, 68, 182), warranty(24)],
     "Lấy nước lạnh bên ngoài, không phải mở cửa.", "Bốn cửa nên mở phần nào chỉ phần đó mất lạnh. Một ngăn dưới chuyển được giữa làm đông và làm mát."),
    (8, "Tủ lạnh mini 90 lít", "tu-lanh-mini-90-lit", "mini-cream", [1, 7], 2, 4290000, None, True, colors("mini", "cream", "blue", "orange", "navy"),
     [("Dung tích", "90 l"), ("Điện năng tiêu thụ", "150 kWh/năm"), ("Độ ồn", "37 dB"), box(50, 55, 85), warranty(12)],
     "Dáng tròn, bốn màu, vừa dưới mặt bàn.", "Cho phòng trọ, phòng làm việc hay quầy nước. Cửa đổi chiều mở được, có một ngăn đá nhỏ."),
    (9, "Tủ đông 200 lít", "tu-dong-200-lit", "freezer", [1, 7], 2, 6900000, None, False, None,
     [("Dung tích", "200 l"), ("Điện năng tiêu thụ", "260 kWh/năm"), ("Độ ồn", "40 dB"), box(103, 58, 89), warranty(24)],
     "Trữ thịt cá cho cả tháng hoặc cho quán ăn.", "Nắp mở lên nên hơi lạnh ở lại trong tủ. Mất điện 24 giờ thực phẩm vẫn còn đông nếu không mở nắp."),
    (10, "Quạt đứng ba tốc độ", "quat-dung-ba-toc-do", "fan", [1, 8], 1, 890000, None, True, None,
     [("Công suất điện", "45 W"), ("Độ ồn", "48 dB"), box(43, 40, 128), warranty(12)],
     "Chỉnh được độ cao, quay 90 độ.", "Lồng quạt tháo được bằng tay để lau cánh. Dùng cùng máy lạnh, có thể để máy cao hơn 2 độ mà vẫn thấy mát."),
    (11, "Máy lọc không khí 360 độ", "may-loc-khong-khi-360-do", "purifier", [1, 8], 1, 3490000, None, True, None,
     [("Phòng phù hợp", "Đến 30 m²"), ("Công suất điện", "38 W"), ("Độ ồn", "24 dB"), box(31, 31, 54), warranty(12)],
     "Hút không khí từ mọi phía, vòng sáng báo mức bụi.", "Màng lọc HEPA và than hoạt tính trong cùng một lõi, thay sáu đến mười hai tháng một lần. Vòng sáng đổi màu theo bụi mịn trong phòng."),
    (12, "Máy giặt cửa trước", "may-giat-cua-truoc", "washer", [2, 9], 3, 8900000, None, True,
     sizes(("9 kg", "9-kg", 8900000), ("11 kg", "11-kg", 10900000)),
     [("Tốc độ vắt", "1400 vòng/phút"), ("Nước mỗi lần giặt", "48 l"), ("Độ ồn", "52 dB"), box(60, 60, 85), warranty(24)],
     "Giặt nhanh 15 phút, vắt kiệt, ít rung.", "Cỡ 9 kg cho ba đến bốn người, 11 kg cho nhà đông hoặc hay giặt chăn. Cửa mở lại được trong những phút đầu để bỏ thêm đồ."),
    (13, "Máy sấy bơm nhiệt 9 kg", "may-say-bom-nhiet-9-kg", "dryer", [2, 9], 3, 14900000, 17900000, True, None,
     [("Khối lượng sấy", "9 kg"), ("Công suất điện", "800 W"), ("Độ ồn", "62 dB"), box(60, 60, 85), warranty(24)],
     "Sấy ở nhiệt độ thấp, quần áo ít co.", "Bơm nhiệt dùng lại hơi nóng nên tốn khoảng một nửa điện so với máy sấy thông hơi. Không cần ống xả, chỉ cần đổ khay nước."),
    (14, "Robot hút bụi tự đổ rác", "robot-hut-bui-tu-do-rac", "robot", [2, 10], 3, 9900000, None, True, None,
     [("Thời gian chạy", "150 phút"), ("Độ ồn", "58 dB"), ("Kích thước", "Đường kính 35 x cao 10 cm"), warranty(12)],
     "Hút và lau, hai tháng mới phải thay túi rác.", "Vẽ bản đồ nhà bằng laser, đặt được vùng cấm trên điện thoại. Chui lọt gầm tủ cao từ 11 cm."),
    (15, "Máy hút bụi cầm tay không dây", "may-hut-bui-cam-tay-khong-day", "stick", [2, 10], 3, 4590000, 5490000, False, None,
     [("Thời gian chạy", "45 phút"), ("Dung tích hộp bụi", "0,6 l"), ("Khối lượng", "2,6 kg"), warranty(12)],
     "Nhẹ 2,6 kg, pin tháo rời.", "Tháo ống dài ra là thành máy hút giường và ghế xe. Đầu hút có đèn nên thấy rõ bụi dưới gầm."),
    (16, "Bàn ủi hơi nước", "ban-ui-hoi-nuoc", "iron", [2, 9], 3, 790000, None, False, None,
     [("Công suất điện", "2400 W"), ("Dung tích bình nước", "0,3 l"), ("Dây điện", "2,5 m"), warranty(12)],
     "Mặt đế inox, nóng trong 30 giây.", "Hơi phun đều ra mũi bàn ủi nên ủi cổ áo và kẽ cúc dễ. Tự ngắt khi để yên 8 phút."),
    (17, "Nồi cơm điện 1,8 lít", "noi-com-dien-1-8-lit", "rice-cooker", [3], 4, 1290000, None, True, None,
     [("Dung tích", "1,8 l"), ("Công suất điện", "700 W"), ("Kích thước", "Đường kính 29 x cao 25 cm"), warranty(12)],
     "Nấu cho bốn đến sáu người, hẹn giờ được.", "Lòng nồi dày 3 mm phủ chống dính, có nấc cháo và nấc gạo lứt. Nắp trong tháo ra rửa được."),
    (18, "Lò vi sóng 25 lít", "lo-vi-song-25-lit", "microwave", [3], 4, 2190000, None, False, None,
     [("Dung tích", "25 l"), ("Công suất điện", "900 W"), box(50, 36, 30), warranty(12)],
     "Hai núm vặn, không phải đọc hướng dẫn.", "Đĩa xoay 27 cm vừa một đĩa cơm lớn. Chế độ rã đông theo khối lượng, từ 100 g đến 1 kg."),
    (19, "Nồi chiên không dầu 5 lít", "noi-chien-khong-dau-5-lit", "air-fryer", [3], 4, 1990000, 2490000, True, None,
     [("Dung tích", "5 l"), ("Công suất điện", "1500 W"), box(27, 30, 33), warranty(12)],
     "Đủ một con gà 1,2 kg.", "Giỏ vuông xếp được nhiều hơn giỏ tròn cùng cỡ, phủ chống dính và cho vào máy rửa bát được."),
    (20, "Ấm siêu tốc 1,7 lít", "am-sieu-toc-1-7-lit", "kettle-blue", [3], 4, 590000, None, True, colors("kettle", "blue", "orange", "navy"),
     [("Dung tích", "1,7 l"), ("Công suất điện", "2000 W"), ("Kích thước", "Đường kính 17 x cao 25 cm"), warranty(12)],
     "Sôi đầy ấm trong 5 phút, ba màu.", "Lòng ấm inox liền khối, vỏ ngoài không nóng tay. Tự ngắt khi sôi hoặc khi cạn nước."),
    (21, "Bếp từ đôi", "bep-tu-doi", "induction", [3], 4, 6490000, None, False, None,
     [("Công suất điện", "3600 W"), box(72, 42, 5), ("Lỗ khoét đá", "68 x 38 cm"), warranty(24)],
     "Hai vùng nấu, đặt nổi hoặc âm mặt đá.", "Mặt kính chịu nhiệt, chín mức lửa và khoá trẻ em. Nồi phải có đáy nhiễm từ: thử bằng một cục nam châm."),
    (22, "Máy xay sinh tố", "may-xay-sinh-to", "blender", [3], 4, 890000, None, False, None,
     [("Dung tích", "1,5 l"), ("Công suất điện", "600 W"), ("Kích thước", "Đường kính 18 x cao 43 cm"), warranty(12)],
     "Xay đá được, cối thuỷ tinh.", "Cối thuỷ tinh dày không ám mùi, lưỡi sáu cánh tháo ra rửa được. Một núm vặn với hai tốc độ và nấc nhồi."),
    (23, "Tivi 4K", "tivi-4k", "tv", [4, 11], 5, 11900000, None, True,
     sizes(("43 inch", "43-inch", 7900000), ("55 inch", "55-inch", 11900000), ("65 inch", "65-inch", 16900000)),
     [("Độ phân giải", "3840 x 2160"), ("Cổng HDMI", "3"), ("Treo tường", "VESA 200 x 200 mm"), warranty(24)],
     "Ba cỡ màn hình, viền mỏng.", "Ngồi cách 1,5 m chọn 43 inch, 2 m chọn 55 inch, từ 2,5 m chọn 65 inch. Xem YouTube, Netflix không cần đầu thu."),
    (24, "Loa thanh kèm loa trầm", "loa-thanh-kem-loa-tram", "soundbar", [4, 12], 5, 4900000, None, True, None,
     [("Công suất loa", "240 W"), ("Kết nối", "HDMI eARC, Bluetooth 5.3"), box(95, 10, 7), warranty(12)],
     "Tiếng thoại rõ, loa trầm không dây.", "Một dây HDMI tới tivi, chỉnh âm lượng bằng điều khiển tivi. Loa trầm đặt ở đâu trong phòng cũng được."),
    (25, "Loa Bluetooth chống nước", "loa-bluetooth-chong-nuoc", "speaker-orange", [4, 12], 5, 890000, None, True, colors("speaker", "orange", "blue", "navy"),
     [("Thời gian phát", "14 giờ"), ("Chống nước", "IPX7"), box(20, 10, 11), warranty(12)],
     "Mang ra bãi biển hay để trong phòng tắm.", "Ngâm nước 1 m trong 30 phút vẫn chạy. Ghép hai loa thành trái và phải bằng một nút."),
    (26, "Tai nghe chống ồn", "tai-nghe-chong-on", "headphones", [4, 12], 5, 2490000, 2990000, True, None,
     [("Thời gian phát", "35 giờ"), ("Khối lượng", "250 g"), ("Kết nối", "Bluetooth 5.3, 3.5 mm"), warranty(12)],
     "Đeo cả ngày không nóng tai.", "Đệm tai thay được, gập gọn vào hộp. Sạc 10 phút nghe thêm 4 giờ."),
    (27, "Điện thoại 6,5 inch", "dien-thoai-6-5-inch", "phone", [5], 5, 8990000, None, True, None,
     [("Màn hình", "6,5 inch, 120 Hz"), ("Bộ nhớ", "8 GB / 256 GB"), ("Pin", "5000 mAh"), warranty(12)],
     "Hai ngày một lần sạc.", "Ba ống kính sau, chụp tối có chống rung. Hai khe SIM và được cập nhật phần mềm năm năm."),
    (28, "Laptop 14 inch", "laptop-14-inch", "laptop", [5], 5, 18900000, None, True, None,
     [("Màn hình", "14 inch, 2240 x 1400"), ("Bộ nhớ", "16 GB / 512 GB"), ("Khối lượng", "1,3 kg"), ("Pin", "12 giờ"), warranty(24)],
     "Nhẹ 1,3 kg, pin đủ một ngày làm việc.", "Hai cổng USB-C, một cổng USB-A và HDMI nên không cần mang đầu chuyển. Thêm được bộ nhớ và ổ cứng."),
    (29, "Máy tính bảng 11 inch", "may-tinh-bang-11-inch", "tablet", [5], 5, 8490000, 9490000, False, None,
     [("Màn hình", "11 inch, 120 Hz"), ("Bộ nhớ", "8 GB / 128 GB"), ("Khối lượng", "480 g"), warranty(12)],
     "Kèm bút và bao da dựng được.", "Viết tay, đọc sách, xem phim. Bao da gập thành giá đỡ hai góc nghiêng."),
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
    (30, "Bộ giặt sấy xếp chồng", "bo-giat-say-xep-chong", "combo-laundry", [2], 22900000,
     "Máy giặt 9 kg, máy sấy 9 kg và khung xếp.",
     "Máy sấy đặt trên máy giặt nên chỉ chiếm một ô 60 x 60 cm. Khung xếp có ngăn kéo để tạm giỏ đồ.",
     [(VARIANTS[(12, "9 kg")], 1), (13, 1)]),
    (31, "Góc xem phim", "goc-xem-phim", "combo-film", [4], 15900000,
     "Tivi 4K 55 inch và loa thanh có loa trầm.",
     "Nối bằng một dây HDMI có sẵn trong hộp, chỉnh cả hai bằng một điều khiển.",
     [(VARIANTS[(23, "55 inch")], 1), (24, 1)]),
]

# product id -> (rating, title, comment, reviewer)
REVIEWS = [
    (2, 5, "Kéo thử trên trang chủ rồi đặt", "Phòng 18 m², máy 12000 BTU vừa đủ. Thợ tới đúng giờ, lắp mất hai tiếng.", "Hải Yến"),
    (12, 4, "Êm hơn máy cũ", "Vắt 1400 vòng mà gần như không rung. Chỉ tiếc ống thoát nước hơi ngắn.", "Quốc Bảo"),
    (26, 5, "Đi máy bay rất đáng", "Bật chống ồn là hết tiếng động cơ, đeo bốn tiếng không đau tai.", "Minh Châu"),
]

CAROUSEL = [  # image key, caption, sub caption, link text, target
    ("banner-cool", "Mát cả nhà", "Máy lạnh, quạt, lọc không khí", "Xem đồ điện lạnh", "/dien-lanh"),
    ("banner-laundry", "Giặt xong, khô ngay", "Máy giặt và máy sấy", "Xem máy giặt, máy sấy", "/giat-say-va-ui"),
    ("banner-kitchen", "Bếp nhỏ, nấu đủ món", "Nồi cơm, ấm, máy xay", "Xem đồ bếp", "/nha-bep"),
    ("banner-film", "Tối nay xem phim", "Tivi, loa thanh, loa Bluetooth", "Xem tivi và loa", "/tivi-va-am-thanh"),
]

PRODUCT_WIDGETS = [  # id, name, category id, number, order by
    (2, "Hàng mới về", None, 8, "Newest"),
    (3, "Đang giảm giá", None, 4, "Discount"),
    (4, "Cho gian bếp", 3, 4, "Newest"),
    (5, "Cho những ngày nóng", 1, 4, "Newest"),
]

PAGES = [  # id, name, slug, body
    (1, "Trung tâm hỗ trợ", "help-center",
     "<h1>Trung tâm hỗ trợ</h1><p>Chưa chắc phòng cần máy bao nhiêu BTU hay bếp có đủ điện không? Gửi cửa hàng diện tích phòng và ảnh tủ điện, chúng tôi sẽ chọn giúp bạn.</p><p>Cập nhật nội dung trang này trong phần quản trị.</p>"),
    (2, "Về Electro Store", "about-us",
     "<h1>Về Electro Store</h1><p>Electro Store bán đồ điện lạnh, điện máy và điện tử cho gia đình. Trang nào cũng ghi công suất, kích thước và thời hạn bảo hành để bạn so sánh được trước khi mua.</p>"),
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
    i.supplier(1, "NCC-GN", "Công ty Điện lạnh Gió Nam", "0318765001", "Trần Thị Hoa", "028 3765 4120", "order@gionam.example", "KCN Tân Bình, Tân Phú, TP.HCM",
               "Đặt trước 10 ngày; công nợ 30 ngày.")
    i.supplier(2, "NCC-BC", "Nhà máy tủ lạnh Bắc Cực", "0109876002", "Phạm Gia Khánh", "0243 812 4550", "sales@baccuc.example", "KCN Thăng Long, Đông Anh, Hà Nội")
    i.supplier(3, "NCC-NS", "Công ty Gia dụng Nhà Sạch", "3702456003", "Lâm Chí Thanh", "0274 322 0167", "sales@nhasach.example", "VSIP 1, Thuận An, Bình Dương",
               "Giao nguyên kiện, kiểm góc thùng khi nhận.")
    i.supplier(4, "NCC-BV", "Xưởng đồ bếp Bếp Vui", "0319876004", "Huỳnh Văn Lộc", "028 3812 1234", "hello@bepvui.example", "Tân Kỳ Tân Quý, Tân Phú, TP.HCM")
    i.supplier(5, "NCC-SX", "Công ty Điện tử Sóng Xanh", "0318765005", "Đinh Thị Lụa", "028 3730 6677", None, "Khu Công nghệ cao, Thủ Đức, TP.HCM")
    i.supplier(6, "NCC-KT", "Đại lý điện máy Kim Thoa", None, "Võ Văn Bảy", "0918 330 442", None, "Tân Phú, TP.HCM", "Ngừng hợp tác do giao trễ.", active=False)

    with_variants = [p[0] for p in PRODUCTS if p[9]]
    simple = [p[0] for p in PRODUCTS if not p[9]]

    # Opening balances when the ledger started (the closed showroom still had a few pieces then).
    for pid in variants_of(*with_variants):
        i.opening(HCM, pid, 10, cost(pid))
        i.opening(HN, pid, 5, cost(pid))
    for pid in simple:
        i.opening(HCM, pid, 16, cost(pid))
        i.opening(HN, pid, 8, cost(pid))
    for pid in [V[(8, "Trắng kem")], V[(23, "55 inch")], 4]:
        i.opening(Q1, pid, 1, cost(pid, 0.95))

    D = inv
    i.document(1, D.DOC_RECEIPT, D.PURCHASE, HCM, D.Ago(50, 9), lines([1, 2, 3], 20, 1.05), supplier=1, reference="GN-1021",
               note="Máy lạnh cho mùa nóng")
    i.document(2, D.DOC_RECEIPT, D.PURCHASE, HCM, D.Ago(46, 9), lines([6, 7, 9], 6) + lines(variants_of(8), 8), supplier=2, reference="BC-0877")
    i.document(3, D.DOC_TRANSFER, D.TRANSFER, Q1, D.Ago(44, 16), out([V[(8, "Trắng kem")], V[(23, "55 inch")], 4], 1), to_warehouse=HCM, received=D.Ago(43, 10),
               note="Đóng showroom Quận 1, chuyển hàng về kho tổng")
    i.document(4, D.DOC_RECEIPT, D.PURCHASE, HN, D.Ago(40, 9), lines([13, 14, 15], 6), supplier=3, reference="NS-0118")
    i.document(5, D.DOC_TRANSFER, D.TRANSFER, HCM, D.Ago(36, 14), out(variants_of(12), 2) + out([1, 2, 6, 10, 17], 4),
               to_warehouse=DN, received=D.Ago(35, 9), note="Hàng cho kho Đà Nẵng mở bán")
    i.document(6, D.DOC_RECEIPT, D.PURCHASE, HCM, D.Ago(34, 10), lines([17, 19, 22], 20, 1.02), supplier=4, reference="BV-0456")
    i.document(7, D.DOC_ISSUE, D.DAMAGED, HCM, D.Ago(30, 17), [(22, 1, None, "Vỡ cối khi vận chuyển"), (V[(23, "43 inch")], 1, None, "Nứt màn hình")],
               note="Kiểm hàng lỗi cuối tháng")
    i.document(8, D.DOC_ISSUE, D.RETURN_TO_SUPPLIER, HCM, D.Ago(27, 11), out([V[(20, "Cam cháy")]], 2, "Màu lệch so với mẫu"), supplier=4)
    i.document(9, D.DOC_RECEIPT, D.PURCHASE, DN, D.Ago(24, 9), lines([24, 26, 27], 10, 1.1), supplier=5, reference="SX-0091",
               status=D.CANCELLED, cancelled=D.Ago(23, 8), cancel_reason="Sai đơn giá, đã lập lại phiếu PN000010")
    i.document(10, D.DOC_RECEIPT, D.PURCHASE, DN, D.Ago(23, 9), lines([24, 26, 27], 10), supplier=5, reference="SX-0091")
    i.document(11, D.DOC_ISSUE, D.GIFT, HN, D.Ago(20, 15), out([16], 2), note="Quà tặng khách mua máy giặt")
    i.document(12, D.DOC_ISSUE, D.INTERNAL_USE, HCM, D.Ago(16, 10), out([V[(23, "65 inch")], 24], 1), note="Bày mẫu tại cửa hàng")
    i.document(13, D.DOC_ISSUE, D.DAMAGED, DN, D.Ago(14, 16), out([10], 1, "Gãy chân đế"), note="Hàng lỗi phát hiện khi soạn đơn")
    i.document(14, D.DOC_RECEIPT, D.PURCHASE, HCM, D.Ago(12, 9), lines(variants_of(12, 23), 4, 1.1), supplier=3, reference="NS-0131",
               note="Giá nhập tăng 10%")
    i.document(15, D.DOC_TRANSFER, D.TRANSFER, HCM, D.Ago(9, 14), out([V[(8, "Xanh dương")], 7, 28], 2), to_warehouse=HN, received=D.Ago(8, 10))
    i.document(16, D.DOC_RECEIPT, D.OTHER_RECEIPT, HN, D.Ago(4, 10), lines([29], 5), status=D.CANCELLED, cancel_reason="Lập trùng phiếu")
    i.document(17, D.DOC_TRANSFER, D.TRANSFER, HCM, D.Ago(2, 15), out(variants_of(25), 2) + out([19], 4), to_warehouse=DN,
               status=D.IN_TRANSIT, note="Gửi chành xe, dự kiến tới sau 2 ngày")
    i.document(18, D.DOC_RECEIPT, D.PURCHASE, HCM, D.Ago(1, 9), lines([4, 11], 5, 1.05), supplier=1, reference="GN-1102", status=D.PENDING,
               note="Chờ QC kiểm hàng")
    i.document(19, D.DOC_ISSUE, D.DAMAGED, HCM, D.Ago(1, 17), out([26], 1, "Mất đệm tai"), status=D.DRAFT)

    i.count(1, HN, D.Ago(18, 7), differences={V[(12, "9 kg")]: (-1, "Thiếu 1 máy, nghi nhầm cỡ"), V[(12, "11 kg")]: (1, "Thừa 1 máy"), 16: (-1, "Mất tem")},
            completed=D.Ago(18, 12), note="Kiểm kê định kỳ")
    i.count(2, HCM, D.Ago(6, 7), products=[4, 7, 28, *variants_of(23)], differences={7: (-1, "Móp cửa, chuyển hàng lỗi")},
            completed=D.Ago(6, 10), note="Kiểm hàng giá trị cao")
    i.count(3, DN, D.Ago(1, 7), differences={6: (-1, None)}, uncounted=[24, 27], status=D.COUNTING, note="Đang đếm kho Đà Nẵng")

    # Reorder levels: a low-stock alert shows when what can be sold falls to the level.
    for pid in variants_of(*with_variants):
        i.min_quantity(HCM, pid, 3)
        i.min_quantity(HN, pid, 6 if pid == V[(20, "Xanh đen")] else 2)  # one level above the stock: shows the alert
    for pid in simple:
        i.min_quantity(HCM, pid, 4)
        i.min_quantity(HN, pid, 2)
    for pid in [*variants_of(12), 1, 2, 6, 10, 17, 24, 26, 27]:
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
    for i, key in enumerate(IMAGES, start=1):
        media_ids[key] = i
        add("t_vibecommerce_core_media", ["Id", "Caption", "FileSize", "FileName", "MediaType"], [i, None, 0, key, 1])  # 1 = MediaType.Image

    category_media = {}
    for cid, (file, _source) in category_image_files().items():
        category_media[cid] = media_ids[file] = len(media_ids) + 1
        add("t_vibecommerce_core_media", ["Id", "Caption", "FileSize", "FileName", "MediaType"], [media_ids[file], None, 0, file, 1])

    def media(key):
        return media_ids[f"electrostore-{key}.jpg"]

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
    for (pid, name, slug, img, cats, brand, price, old, featured, variants, specs, short, desc) in PRODUCTS:
        count, total = review_stats.get(pid, (0, 0))
        rating = Raw(f"{total / count:.1f}") if count else None
        spec = "<table><tbody>" + "".join(f"<tr><td>{label}</td><td>{value}</td></tr>" for label, value in specs) + "</tbody></table>"
        short_html, desc_html = f"<p>{short}</p>", f"<p>{desc}</p>"
        PRICE[pid] = (price, old)
        # Parents with variants carry no stock themselves; each variant (child product) has its own.
        add("t_vibecommerce_catalog_products", product_cols, product_row(
            pid, name, slug, short_html, desc_html, spec, price, old, bool(variants), True, featured,
            0 if variants else 60, f"ES-{pid:03d}", None if variants else name.upper(), pid, media(img), count, rating,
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
                False, False, False, 25, f"ES-{pid:03d}-{number:02d}", value, 0, media(value_image or img), 0, None, None, Ts()))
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
            False, 0, f"ES-{pid:03d}", name.upper(), pid, media(img), 0, None, None, Ts()))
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
    slides = [{"Image": f"electrostore-{img}.jpg", "ImageUrl": None, "Caption": cap, "SubCaption": sub,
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

    lines = ["# Electro Store sample images", "",
             "Appliances modelled and rendered for this theme (with Bob): no photo, 3D model or brand of somebody else is in them. "
             "They come under the licence of this project.", "",
             "| File | Copy of |", "|---|---|"]
    for file, source in sorted(category_image_files().values()):
        lines.append(f"| {file} | {source} |")
    (OUT / "CREDITS.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    sample_translations.write(OUT)
    print(f"wrote {OUT.relative_to(REPO)} ({len(PRODUCTS) + len(COMBOS)} products, {len(IMAGES) + len(CATEGORIES)} images, "
          f"{len(rows[inv.MOVEMENTS][1])} stock ledger rows)")


if __name__ == "__main__":
    main()
