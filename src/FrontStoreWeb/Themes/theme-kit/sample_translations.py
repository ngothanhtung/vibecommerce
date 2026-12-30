"""Translations of the sample data sets, shared by the three build_sample_data.py scripts.

The SQL script of a set is written in Vietnamese. `write(set folder)` reads its text literals, translates them with
sample-translations.txt and writes SampleContent/<Set>/Translations/{en-US,ja-JP,ko-KR}.json: Vietnamese literal ->
translated literal, exactly as they stand in the script (SampleDataService replaces whole literals while loading).
It stops when a Vietnamese text has no translation.
"""
import json
import re
import unicodedata
from pathlib import Path

HERE = Path(__file__).resolve().parent
CULTURES = ("en-US", "ja-JP", "ko-KR")
VIETNAMESE = re.compile(r"[À-ỹĐđ]")
LITERAL = re.compile(r"'((?:[^']|'')*)'")
ENTITY = re.compile(r'^INSERT INTO "t_vibecommerce_core_entities" .*? VALUES \(\d+, \'([^\']+)\', \'((?:[^\']|\'\')*)\', \d+, \'(\w+)\'\)')
NUMBER = re.compile(r"\d+")

# Content translations an admin entered for the deleted records: the sample records reuse their ids.
DELETE_CONTENT_TRANSLATIONS = (
    'DELETE FROM "t_vibecommerce_localization_localized_content_properties" WHERE "EntityType" IN '
    "('Product', 'Category', 'Brand', 'Page', 'MenuItem', 'WidgetInstance', 'ProductAttribute', 'NewsItem');")

# The scripts bypass EF: tell the running hosts to reload settings and texts (ChangeNotificationListener).
NOTIFY_HOSTS = ["SELECT pg_notify('vibe_changes', 'settings');", "SELECT pg_notify('vibe_changes', 'localization');"]


def load():
    """(translations, kept texts): the first is {Vietnamese: (en, ja, ko)}."""
    texts, kept = {}, set()
    for number, line in enumerate((HERE / "sample-translations.txt").read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip() or line.startswith("#"):
            continue
        if line.startswith("= "):
            kept.add(line[2:].strip())
            continue
        cells = [cell.strip() for cell in line.split(" | ")]
        if len(cells) != 4 or not all(cells):
            raise SystemExit(f"sample-translations.txt:{number}: expected 'vi | en | ja | ko'")
        if cells[0] in texts:
            raise SystemExit(f"sample-translations.txt:{number}: '{cells[0]}' is there twice")
        texts[cells[0]] = tuple(cells[1:])
    return texts, kept


def slugify(text):
    text = re.sub(r"\([^)]*\)", "", text).replace("đ", "d").replace("Đ", "D").replace("'", "")
    text = unicodedata.normalize("NFD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


class Translator:
    def __init__(self, texts, kept, index, slugs):
        self.texts = {vi: cells[index] for vi, cells in texts.items()}
        self.upper = {vi.upper(): text.upper() for vi, text in self.texts.items()}
        self.kept = kept
        self.slugs = slugs
        self.missing = []

    def text(self, value):
        """One text without markup, or None when it is not known."""
        if value in self.texts:
            return self.texts[value]
        if value in self.kept:
            return value
        if value in self.upper:  # Product.NormalizedName
            return self.upper[value]
        numbers = NUMBER.findall(value)
        if numbers:
            counter = iter(range(len(numbers)))
            template = self.texts.get(NUMBER.sub(lambda _: "{%d}" % next(counter), value))
            if template:
                return re.sub(r"\{(\d+)\}", lambda m: numbers[int(m[1])], template)
        head, colon, note = value.partition(": ")  # "Huỷ phiếu: <note>", "Đếm được 58, …: <note>"
        if colon and (first := self.text(head)) and (rest := self.text(note)):
            return f"{first}: {rest}"
        for cut in [m.start() for m in re.finditer(" ", value)][::-1]:  # variant: "<product> <option value>"
            name, option = value[:cut], value[cut + 1:]
            if name in self.texts and (option in self.texts or not VIETNAMESE.search(option)):
                return f"{self.texts[name]} {self.texts.get(option, option)}"
        return None if VIETNAMESE.search(value) else value

    def fragment(self, value):
        """A text inside markup or JSON: surrounding spaces and a leading "1 × " stay."""
        match = re.fullmatch(r"(\s*(?:\d+ × )?)(.*?)(\s*)", value, re.S)
        translated = self.text(match[2])
        if translated is None:
            self.missing.append(match[2])
            return value
        return match[1] + translated + match[3]

    def literal(self, value):
        if value in self.slugs:
            return self.slugs[value]
        if value.startswith("[{{"):  # widget data, option values (braces are doubled for ExecuteSqlRaw)
            def item(match):
                return f'"{self.slug_path(match[1]) or self.fragment(match[1])}"'
            return re.sub(r'(?<=:)"([^"]*)"', item, value)
        if value.startswith("<"):
            return re.sub(r"(?<=>)[^<>]+(?=<)", lambda m: self.fragment(m[0]), value)
        translated = self.text(value)
        if translated is None:
            self.missing.append(value)
            return value
        return translated

    def slug_path(self, value):
        return f"/{self.slugs.get(value[1:], value[1:])}" if value.startswith("/") else None


def english_slugs(sql, texts):
    """URLs from the English names, for every language: {slug: slug}, variants ("<slug>-m") included."""
    slugs = {}
    literals = {m.replace("''", "'") for m in LITERAL.findall(sql)}
    for line in sql.splitlines():
        match = ENTITY.match(line)
        if match and match[3] != "Page":
            slugs[match[1]] = slugify(texts[match[2].replace("''", "'")][0])
    for page in ("dat-ban",):
        if page in literals:
            slugs[page] = "book-a-table"
    if len(set(slugs.values())) != len(slugs):
        raise SystemExit(f"two sample records get the same English URL: {sorted(slugs.values())}")
    parents = sorted(slugs, key=len, reverse=True)
    for literal in literals:
        parent = next((p for p in parents if literal.startswith(p + "-")), None)
        if literal not in slugs and parent and re.fullmatch(r"[a-z0-9-]+", literal):
            slugs[literal] = slugs[parent] + literal[len(parent):]
    return slugs


def write(folder):
    folder = Path(folder)
    texts, kept = load()
    sql = (folder / "ResetToSampleData_Postgres.sql").read_text(encoding="utf-8")
    literals = list(dict.fromkeys(m.replace("''", "'") for m in LITERAL.findall(sql)))
    slugs = english_slugs(sql, texts)
    out = folder / "Translations"
    out.mkdir(exist_ok=True)
    for index, culture in enumerate(CULTURES):
        translator = Translator(texts, kept, index, slugs)
        result = {}
        for literal in literals:
            translated = translator.literal(literal)
            if translated != literal:
                result[literal] = translated
        if translator.missing:
            raise SystemExit(f"{folder.name} ({culture}): no translation in sample-translations.txt for\n  " + "\n  ".join(dict.fromkeys(translator.missing)))
        (out / f"{culture}.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {folder.name}/Translations ({len(CULTURES)} languages)")
