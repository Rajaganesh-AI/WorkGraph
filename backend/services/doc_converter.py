"""
Converts an arbitrary process document (.docx) into the WorkGraph template structure.

Flow:
  1. Extract text from the uploaded .docx (reuses docx_parser)
  2. Send to GPT-4o with a conversion prompt → get structured template text
  3. Write the structured text into a new .docx using python-docx
  4. Return the bytes of the generated .docx for download
"""

import io
import json
from openai import OpenAI
from docx import Document
from docx.shared import Pt, RGBColor, Inches
from docx.oxml.ns import qn
from docx.oxml import OxmlElement
from docx.enum.text import WD_ALIGN_PARAGRAPH


# ── Palette ───────────────────────────────────────────────────────────────────
NAVY      = RGBColor(0x0B, 0x3C, 0x5D)
AQUA      = RGBColor(0x48, 0xC9, 0xB0)
CHARCOAL  = RGBColor(0x2C, 0x2C, 0x2C)
GRAY      = RGBColor(0x64, 0x74, 0x8B)
WHITE     = RGBColor(0xFF, 0xFF, 0xFF)


_CONVERSION_SYSTEM_PROMPT = """
You are an expert business process analyst. Your job is to read a process document
and restructure its content into the WorkGraph template format.

Return ONLY a valid JSON object (no markdown, no extra text) with this structure:

{
  "process_name": "<name of the process>",
  "process_description": "<one paragraph summary>",
  "version": "1.0",
  "primary_owner_department": "<department name or empty string>",
  "trigger": "<what initiates this process or empty string>",
  "outcomes": ["<expected outcome 1>", "<expected outcome 2>"],
  "roles": [
    {
      "role_id": "<snake_case_id>",
      "role_name": "<Role Name>",
      "department": "<Department>",
      "responsibilities": "<brief description>"
    }
  ],
  "phases": [
    {
      "phase_id": "<snake_case_id>",
      "phase_name": "<Phase Name>",
      "order": 1,
      "description": "<phase description>",
      "steps": [
        {
          "step_id": "<snake_case_id>",
          "step_name": "<Step Name>",
          "order": 1,
          "owner_role_id": "<role_id from roles list>",
          "sla_days": <integer or null>,
          "type": "<manual|automated|review|approval|decision|notification>",
          "parallel": false,
          "description": "<what happens in this step>",
          "tasks": [
            {
              "task_id": "<snake_case_id>",
              "task_name": "<Task Name>",
              "type": "<action|check|communication|system|document>",
              "conditional": false,
              "condition": "<condition string or empty string>"
            }
          ],
          "decisions": [
            {
              "condition": "<decision question>",
              "outcomes": [
                {
                  "label": "<outcome label>",
                  "next_step_id": "<step_id or TERMINAL>"
                }
              ]
            }
          ]
        }
      ]
    }
  ],
  "sla_highlights": [
    {"step_id": "<step_id>", "step_name": "<name>", "sla_days": <int>}
  ],
  "compliance": [
    {"rule": "<rule name>", "description": "<description>"}
  ]
}

Rules:
- Extract ALL phases, steps, and tasks from the document. Do not summarize or skip.
- If the document does not use explicit phases, group steps into logical phases.
- Assign realistic SLA days from any time references in the document; use null if none found.
- Map every step to a role from the roles list using snake_case role IDs.
- Capture all decision/gateway points.
- Return only the JSON — no additional commentary.
""".strip()


def convert_document(text: str, client: OpenAI) -> dict:
    """
    Send extracted document text to GPT-4o and return the structured conversion dict.
    """
    response = client.chat.completions.create(
        model="gpt-4o",
        messages=[
            {"role": "system", "content": _CONVERSION_SYSTEM_PROMPT},
            {"role": "user", "content": (
                "Convert the following process document to the WorkGraph template structure:\n\n"
                + text
            )},
        ],
        temperature=0,
        response_format={"type": "json_object"},
    )
    return json.loads(response.choices[0].message.content)


# ── Docx generation helpers ───────────────────────────────────────────────────

def _set_cell_bg(cell, hex_color: str):
    tc = cell._tc
    tcPr = tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hex_color)
    tcPr.append(shd)


def _divider(doc):
    p = doc.add_paragraph()
    pPr = p._p.get_or_add_pPr()
    pBdr = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), "4")
    bottom.set(qn("w:space"), "1")
    bottom.set(qn("w:color"), "48C9B0")
    pBdr.append(bottom)
    pPr.append(pBdr)
    p.paragraph_format.space_before = Pt(4)
    p.paragraph_format.space_after = Pt(6)


def _heading(doc, text, level=1):
    p = doc.add_paragraph()
    p.style = doc.styles["Normal"]
    p.paragraph_format.space_before = Pt(14 if level == 1 else 8)
    p.paragraph_format.space_after = Pt(4)
    r = p.add_run(text)
    r.bold = True
    r.font.size = Pt(16 if level == 1 else 13 if level == 2 else 11)
    r.font.color.rgb = NAVY


def _tbl_header(table, headers):
    row = table.rows[0]
    for i, h in enumerate(headers):
        cell = row.cells[i]
        _set_cell_bg(cell, "0B3C5D")
        para = cell.paragraphs[0]
        para.paragraph_format.space_before = Pt(2)
        para.paragraph_format.space_after = Pt(2)
        r = para.add_run(h)
        r.bold = True
        r.font.color.rgb = WHITE
        r.font.size = Pt(9)


def _tbl_row(table, values, idx=0):
    row = table.add_row()
    bg = "EBF5FB" if idx % 2 == 0 else "FFFFFF"
    for i, val in enumerate(values):
        cell = row.cells[i]
        _set_cell_bg(cell, bg)
        para = cell.paragraphs[0]
        para.paragraph_format.space_before = Pt(2)
        para.paragraph_format.space_after = Pt(2)
        r = para.add_run(str(val) if val is not None else "")
        r.font.color.rgb = CHARCOAL
        r.font.size = Pt(9)


def build_converted_docx(data: dict) -> bytes:
    """
    Take the structured dict returned by GPT-4o and write it into a formatted .docx.
    Returns the .docx as bytes for HTTP streaming.
    """
    doc = Document()

    for section in doc.sections:
        section.top_margin    = Inches(0.75)
        section.bottom_margin = Inches(0.75)
        section.left_margin   = Inches(0.9)
        section.right_margin  = Inches(0.9)

    # Title
    title = doc.add_paragraph()
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title.paragraph_format.space_before = Pt(16)
    r = title.add_run(data.get("process_name", "Process Document"))
    r.bold = True
    r.font.size = Pt(20)
    r.font.color.rgb = NAVY

    sub = doc.add_paragraph()
    sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r2 = sub.add_run("Generated by WorkGraph Document Converter — review and adjust before uploading")
    r2.italic = True
    r2.font.size = Pt(9)
    r2.font.color.rgb = GRAY

    _divider(doc)

    # ── SECTION 1: Process Overview ──────────────────────────────────────────
    _heading(doc, "SECTION 1 — PROCESS OVERVIEW", level=1)
    _divider(doc)

    ov_tbl = doc.add_table(rows=1, cols=2)
    ov_tbl.style = "Table Grid"
    _tbl_header(ov_tbl, ["Field", "Value"])
    overview_rows = [
        ("Process Name",             data.get("process_name", "")),
        ("Version",                  data.get("version", "1.0")),
        ("Description",              data.get("process_description", "")),
        ("Primary Owner Department", data.get("primary_owner_department", "")),
        ("Trigger",                  data.get("trigger", "")),
        ("Outcomes",                 ", ".join(data.get("outcomes", []))),
    ]
    for i, (f, v) in enumerate(overview_rows):
        _tbl_row(ov_tbl, [f, v], i)

    doc.add_paragraph()

    # ── SECTION 2: Roles ─────────────────────────────────────────────────────
    _heading(doc, "SECTION 2 — ROLES & DEPARTMENTS", level=1)
    _divider(doc)

    roles_tbl = doc.add_table(rows=1, cols=4)
    roles_tbl.style = "Table Grid"
    _tbl_header(roles_tbl, ["Role ID", "Role Name", "Department", "Responsibilities"])
    for i, role in enumerate(data.get("roles", [])):
        _tbl_row(roles_tbl, [
            role.get("role_id", ""),
            role.get("role_name", ""),
            role.get("department", ""),
            role.get("responsibilities", ""),
        ], i)

    doc.add_paragraph()

    # ── SECTION 3: Phases ────────────────────────────────────────────────────
    _heading(doc, "SECTION 3 — PROCESS PHASES", level=1)
    _divider(doc)

    ph_tbl = doc.add_table(rows=1, cols=4)
    ph_tbl.style = "Table Grid"
    _tbl_header(ph_tbl, ["Phase ID", "Phase Name", "Order", "Description"])
    for i, ph in enumerate(data.get("phases", [])):
        _tbl_row(ph_tbl, [
            ph.get("phase_id", ""),
            ph.get("phase_name", ""),
            ph.get("order", i + 1),
            ph.get("description", ""),
        ], i)

    doc.add_paragraph()

    # ── SECTION 4: Steps ─────────────────────────────────────────────────────
    _heading(doc, "SECTION 4 — PROCESS STEPS", level=1)
    _divider(doc)

    st_tbl = doc.add_table(rows=1, cols=9)
    st_tbl.style = "Table Grid"
    _tbl_header(st_tbl, [
        "Step ID", "Phase ID", "Order", "Step Name",
        "Owner Role ID", "SLA (days)", "Type", "Parallel?", "Description",
    ])
    row_idx = 0
    for ph in data.get("phases", []):
        for step in ph.get("steps", []):
            _tbl_row(st_tbl, [
                step.get("step_id", ""),
                ph.get("phase_id", ""),
                step.get("order", ""),
                step.get("step_name", ""),
                step.get("owner_role_id", ""),
                step.get("sla_days", ""),
                step.get("type", ""),
                "yes" if step.get("parallel") else "no",
                step.get("description", ""),
            ], row_idx)
            row_idx += 1

    doc.add_paragraph()

    # ── SECTION 5: Tasks ─────────────────────────────────────────────────────
    _heading(doc, "SECTION 5 — TASKS", level=1)
    _divider(doc)

    tk_tbl = doc.add_table(rows=1, cols=6)
    tk_tbl.style = "Table Grid"
    _tbl_header(tk_tbl, [
        "Task ID", "Step ID", "Task Name", "Type", "Conditional?", "Condition",
    ])
    row_idx = 0
    for ph in data.get("phases", []):
        for step in ph.get("steps", []):
            for task in step.get("tasks", []):
                _tbl_row(tk_tbl, [
                    task.get("task_id", ""),
                    step.get("step_id", ""),
                    task.get("task_name", ""),
                    task.get("type", ""),
                    "yes" if task.get("conditional") else "no",
                    task.get("condition", ""),
                ], row_idx)
                row_idx += 1

    doc.add_paragraph()

    # ── SECTION 6: Decision Points ───────────────────────────────────────────
    _heading(doc, "SECTION 6 — DECISION POINTS", level=1)
    _divider(doc)

    dec_tbl = doc.add_table(rows=1, cols=4)
    dec_tbl.style = "Table Grid"
    _tbl_header(dec_tbl, ["Step ID", "Condition / Question", "Outcome Label", "Next Step / TERMINAL"])
    row_idx = 0
    for ph in data.get("phases", []):
        for step in ph.get("steps", []):
            for dec in step.get("decisions", []):
                for outcome in dec.get("outcomes", []):
                    _tbl_row(dec_tbl, [
                        step.get("step_id", ""),
                        dec.get("condition", ""),
                        outcome.get("label", ""),
                        outcome.get("next_step_id", ""),
                    ], row_idx)
                    row_idx += 1

    doc.add_paragraph()

    # ── SECTION 7: SLA Highlights ────────────────────────────────────────────
    _heading(doc, "SECTION 7 — SLA HIGHLIGHTS", level=1)
    _divider(doc)

    sla_tbl = doc.add_table(rows=1, cols=3)
    sla_tbl.style = "Table Grid"
    _tbl_header(sla_tbl, ["Step ID", "Step Name", "SLA (days)"])
    for i, sla in enumerate(data.get("sla_highlights", [])):
        _tbl_row(sla_tbl, [
            sla.get("step_id", ""),
            sla.get("step_name", ""),
            sla.get("sla_days", ""),
        ], i)

    doc.add_paragraph()

    # ── SECTION 8: Compliance ────────────────────────────────────────────────
    _heading(doc, "SECTION 8 — COMPLIANCE & REGULATORY NOTES", level=1)
    _divider(doc)

    comp_tbl = doc.add_table(rows=1, cols=2)
    comp_tbl.style = "Table Grid"
    _tbl_header(comp_tbl, ["Rule / Standard", "Description"])
    for i, c in enumerate(data.get("compliance", [])):
        _tbl_row(comp_tbl, [
            c.get("rule", ""),
            c.get("description", ""),
        ], i)

    doc.add_paragraph()

    # Footer
    _divider(doc)
    foot = doc.add_paragraph()
    foot.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = foot.add_run(
        "WorkGraph Document Converter  |  "
        "Review this document, make any corrections, then upload it via the WorkGraph dashboard."
    )
    r.font.size = Pt(8)
    r.font.color.rgb = GRAY
    r.italic = True

    buf = io.BytesIO()
    doc.save(buf)
    buf.seek(0)
    return buf.read()
