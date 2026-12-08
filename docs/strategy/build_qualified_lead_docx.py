from pathlib import Path
import re

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "KEN_RESEARCH_QUALIFIED_LEAD_ENGINE.md"
OUTPUT = ROOT / "Ken_Research_Qualified_Lead_Engine_Strategy_Implementation.docx"

RED = "CC2936"
DARK = "1F2937"
LIGHT = "F3F4F6"
MID = "6B7280"


def shade(cell, fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), fill)
    tc_pr.append(shd)


def set_cell_text(cell, text, bold=False, color=DARK, size=8.5):
    cell.text = ""
    p = cell.paragraphs[0]
    run = p.add_run(text.strip())
    run.bold = bold
    run.font.name = "Aptos"
    run.font.size = Pt(size)
    run.font.color.rgb = RGBColor.from_string(color)
    cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER


def add_inline(paragraph, text):
    pattern = re.compile(r"(\*\*.*?\*\*|`.*?`|https?://\S+)")
    pos = 0
    for match in pattern.finditer(text):
        if match.start() > pos:
            paragraph.add_run(text[pos:match.start()])
        token = match.group(0)
        if token.startswith("**"):
            run = paragraph.add_run(token[2:-2])
            run.bold = True
        elif token.startswith("`"):
            run = paragraph.add_run(token[1:-1])
            run.font.name = "Consolas"
            run.font.size = Pt(8.5)
            run.font.color.rgb = RGBColor.from_string(RED)
        elif token.startswith("http"):
            run = paragraph.add_run(token)
            run.underline = True
            run.font.color.rgb = RGBColor(0x05, 0x63, 0xC1)
        pos = match.end()
    if pos < len(text):
        paragraph.add_run(text[pos:])


def style_doc(doc):
    styles = doc.styles
    normal = styles["Normal"]
    normal.font.name = "Aptos"
    normal.font.size = Pt(9.5)
    normal.font.color.rgb = RGBColor.from_string(DARK)
    normal.paragraph_format.space_after = Pt(5)
    normal.paragraph_format.line_spacing = 1.08

    for name, size, color in [
        ("Title", 27, RED),
        ("Heading 1", 17, DARK),
        ("Heading 2", 13, RED),
        ("Heading 3", 10.5, DARK),
    ]:
        style = styles[name]
        style.font.name = "Aptos Display"
        style.font.size = Pt(size)
        style.font.bold = True
        style.font.color.rgb = RGBColor.from_string(color)
        style.paragraph_format.space_before = Pt(10)
        style.paragraph_format.space_after = Pt(5)

    for section in doc.sections:
        section.top_margin = Inches(0.7)
        section.bottom_margin = Inches(0.65)
        section.left_margin = Inches(0.72)
        section.right_margin = Inches(0.72)
        footer = section.footer.paragraphs[0]
        footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
        r = footer.add_run("KEN RESEARCH  |  QUALIFIED LEAD ENGINE  |  28 OCTOBER 2026")
        r.font.name = "Aptos"
        r.font.size = Pt(7)
        r.font.color.rgb = RGBColor.from_string(MID)


def add_cover(doc):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(95)
    r = p.add_run("KEN RESEARCH")
    r.bold = True
    r.font.name = "Aptos Display"
    r.font.size = Pt(14)
    r.font.color.rgb = RGBColor.from_string(RED)

    title = doc.add_paragraph(style="Title")
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title.add_run("Qualified Lead Engine")

    sub = doc.add_paragraph()
    sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = sub.add_run("Signal-to-SQL Strategy and 90-Day Implementation Plan")
    r.font.name = "Aptos Display"
    r.font.size = Pt(16)
    r.font.color.rgb = RGBColor.from_string(DARK)

    line = doc.add_paragraph()
    line.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = line.add_run("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━")
    r.font.color.rgb = RGBColor.from_string(RED)

    meta = doc.add_paragraph()
    meta.alignment = WD_ALIGN_PARAGRAPH.CENTER
    meta.paragraph_format.space_before = Pt(28)
    r = meta.add_run("Prepared for Pranav and the Ken Research growth, product and sales teams\n28 October 2026")
    r.font.name = "Aptos"
    r.font.size = Pt(10)
    r.font.color.rgb = RGBColor.from_string(MID)

    box = doc.add_table(rows=1, cols=1)
    box.alignment = WD_TABLE_ALIGNMENT.CENTER
    box.autofit = False
    box.columns[0].width = Inches(5.8)
    cell = box.cell(0, 0)
    shade(cell, LIGHT)
    set_cell_text(
        cell,
        "Purpose: Convert Ken Research's existing traffic and content-distribution scale into more valid inquiries, sales-qualified leads, pipeline and revenue.",
        size=10,
    )

    doc.add_page_break()


def parse_table(lines, start, doc):
    rows = []
    i = start
    while i < len(lines) and lines[i].strip().startswith("|"):
        row = [c.strip() for c in lines[i].strip().strip("|").split("|")]
        if not all(re.fullmatch(r":?-{3,}:?", c) for c in row):
            rows.append(row)
        i += 1
    if not rows:
        return i
    cols = max(len(r) for r in rows)
    table = doc.add_table(rows=len(rows), cols=cols)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.style = "Table Grid"
    table.autofit = True
    for r_idx, row in enumerate(rows):
        for c_idx in range(cols):
            text = row[c_idx] if c_idx < len(row) else ""
            cell = table.cell(r_idx, c_idx)
            set_cell_text(cell, text, bold=(r_idx == 0), color=("FFFFFF" if r_idx == 0 else DARK))
            shade(cell, RED if r_idx == 0 else ("FFFFFF" if r_idx % 2 else LIGHT))
    doc.add_paragraph().paragraph_format.space_after = Pt(2)
    return i


def build():
    source_lines = SOURCE.read_text(encoding="utf-8").splitlines()
    doc = Document()
    style_doc(doc)
    add_cover(doc)

    # Skip the Markdown title/subtitle/metadata already represented on the cover.
    start = next(i for i, line in enumerate(source_lines) if line.startswith("## 1."))
    lines = source_lines[start:]
    i = 0
    while i < len(lines):
        raw = lines[i]
        text = raw.strip()
        if not text or text == "---":
            i += 1
            continue
        if text.startswith("|"):
            i = parse_table(lines, i, doc)
            continue
        if text.startswith("### "):
            doc.add_heading(text[4:], level=2)
        elif text.startswith("#### "):
            doc.add_heading(text[5:], level=3)
        elif text.startswith("## "):
            doc.add_heading(text[3:], level=1)
        elif re.match(r"^\d+\. \*\*", text):
            p = doc.add_paragraph(style="List Number")
            add_inline(p, re.sub(r"^\d+\. ", "", text))
        elif text.startswith("- "):
            p = doc.add_paragraph(style="List Bullet")
            add_inline(p, text[2:])
        elif re.match(r"^\d+\. ", text):
            p = doc.add_paragraph(style="List Number")
            add_inline(p, re.sub(r"^\d+\. ", "", text))
        else:
            p = doc.add_paragraph()
            add_inline(p, text)
        i += 1

    doc.save(OUTPUT)
    print(OUTPUT)


if __name__ == "__main__":
    build()
