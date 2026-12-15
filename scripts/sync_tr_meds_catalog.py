"""TİTCK SKRS e-Reçete Aktif Ürünler listesinden ilaç/takviye kataloğu üretir.

Kaynak mantığı: github.com/tugcantopaloglu/turkish-medicine-api
Kullanım: python3 scripts/sync_tr_meds_catalog.py
"""
from __future__ import annotations

import datetime as dt
import io
import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

SOURCE_PAGE = "https://www.titck.gov.tr/dinamikmodul/43"
USER_AGENT = "Mozilla/5.0 (compatible; VitalArcCatalogSync/1.0)"
ROOT = Path(__file__).resolve().parents[1]
OUT_PATH = ROOT / "vendor" / "tr-meds-catalog.json"

NS = {
    "m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
}
REL_ATTR = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"


def fetch_bytes(url: str, timeout: int = 45) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def pick_latest_xlsx_url(html: str) -> tuple[str, str]:
    links = re.findall(r"""href=["']([^"']+\.xlsx)["']""", html, re.I)
    if not links:
        raise RuntimeError("TİTCK sayfasında .xlsx bağlantısı bulunamadı.")
    main_links = [
        u for u in links
        if "ekliste" not in u.lower() and "skrs" in u.lower()
    ] or [u for u in links if "ekliste" not in u.lower()] or links
    url = urllib.request.urljoin(SOURCE_PAGE, main_links[0])
    m = re.search(r"(\d{2})\.(\d{2})\.(\d{4})", url)
    updated = (
        f"{m.group(3)}-{m.group(2)}-{m.group(1)}"
        if m
        else dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d")
    )
    return url, updated


def col_letters(cell_ref: str) -> str:
    return "".join(ch for ch in cell_ref if ch.isalpha())


def read_cell_text(cell: ET.Element, shared_strings: list[str]) -> str:
    t = cell.attrib.get("t")
    v = cell.find("m:v", NS)
    if v is None:
        is_el = cell.find("m:is", NS)
        if is_el is None:
            return ""
        return "".join(x.text or "" for x in is_el.findall(".//m:t", NS)).strip()
    if t == "s":
        idx = int(v.text or "0")
        return shared_strings[idx].strip() if 0 <= idx < len(shared_strings) else ""
    return (v.text or "").strip()


def tr_norm(s: str) -> str:
    return (
        s.replace("İ", "i")
        .replace("I", "ı")
        .replace("\u0307", "")
        .strip()
        .lower()
    )


def parse_active_products(xlsx_bytes: bytes) -> list[list[str]]:
    with zipfile.ZipFile(io.BytesIO(xlsx_bytes)) as zf:
        wb = ET.fromstring(zf.read("xl/workbook.xml"))
        rels = ET.fromstring(zf.read("xl/_rels/workbook.xml.rels"))
        rel_map = {el.attrib["Id"]: el.attrib["Target"] for el in rels}

        target = None
        sheets = wb.findall(".//m:sheet", NS)
        for sh in sheets:
            name = tr_norm(sh.attrib.get("name", ""))
            rid = sh.attrib.get(REL_ATTR, "")
            if "aktif" in name:
                target = rel_map.get(rid)
                break
        if not target and sheets:
            target = rel_map.get(sheets[0].attrib.get(REL_ATTR, ""))
        if not target:
            raise RuntimeError("Çalışma sayfası bulunamadı.")
        if not target.startswith("xl/"):
            target = "xl/" + target.lstrip("/")

        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            sst = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in sst.findall(".//m:si", NS):
                shared_strings.append(
                    "".join(t.text or "" for t in si.findall(".//m:t", NS))
                )

        sheet_root = ET.fromstring(zf.read(target))
        rows = sheet_root.findall(".//m:sheetData/m:row", NS)

        header_idx = None
        name_col = "A"
        code_col = "B"
        for i, row in enumerate(rows[:15]):
            cols: dict[str, str] = {}
            for cell in row.findall("m:c", NS):
                cl = col_letters(cell.attrib.get("r", ""))
                cols[cl] = read_cell_text(cell, shared_strings)
            joined = {k: tr_norm(v) for k, v in cols.items()}
            found_name = [k for k, v in joined.items() if "ilaç adı" in v or "ilac adi" in v]
            if found_name:
                header_idx = i
                name_col = found_name[0]
                found_code = [k for k, v in joined.items() if "barkod" in v]
                if found_code:
                    code_col = found_code[0]
                break

        if header_idx is None:
            raise RuntimeError("'İlaç Adı' başlık satırı bulunamadı.")

        items: list[list[str]] = []
        seen: set[tuple[str, str]] = set()
        for row in rows[header_idx + 1:]:
            name_val = ""
            code_val = ""
            for cell in row.findall("m:c", NS):
                cl = col_letters(cell.attrib.get("r", ""))
                if cl == name_col:
                    name_val = " ".join(read_cell_text(cell, shared_strings).split())
                elif cl == code_col:
                    raw_code = read_cell_text(cell, shared_strings)
                    if re.fullmatch(r"\d{8,14}", raw_code):
                        code_val = raw_code
            if not name_val:
                continue
            key = (name_val, code_val)
            if key in seen:
                continue
            seen.add(key)
            items.append([name_val, code_val] if code_val else [name_val])

        return items


def main() -> int:
    html = fetch_bytes(SOURCE_PAGE, timeout=30).decode("utf-8", "ignore")
    xlsx_url, updated = pick_latest_xlsx_url(html)
    xlsx_bytes = fetch_bytes(xlsx_url, timeout=90)
    items = parse_active_products(xlsx_bytes)
    if len(items) < 1000:
        raise RuntimeError(f"Beklenmeyen düşük ürün sayısı: {len(items)}")

    payload = {
        "source": "TİTCK SKRS e-Reçete Aktif Ürünler",
        "updated": updated,
        "count": len(items),
        "items": items,
    }
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"TİTCK kataloğu güncellendi: {len(items)} ürün ({updated}) -> {OUT_PATH.name}")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"HATA: {exc}", file=sys.stderr)
        raise SystemExit(1)
