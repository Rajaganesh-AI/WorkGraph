"""
One-time script to generate Templates/Process_Document_Template.docx
Run from the workspace root:  python backend/scripts/generate_template.py
"""

from pathlib import Path
from docx import Document
from docx.shared import Pt, RGBColor, Inches
from docx.oxml.ns import qn
from docx.oxml import OxmlElement
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_ALIGN_VERTICAL


# ── Palette (healthcare theme) ────────────────────────────────────────────────
NAVY      = RGBColor(0x0B, 0x3C, 0x5D)
AQUA      = RGBColor(0x48, 0xC9, 0xB0)
MED_GREEN = RGBColor(0x2E, 0xCC, 0x71)
CHARCOAL  = RGBColor(0x2C, 0x2C, 0x2C)
LIGHT_BG  = RGBColor(0xEB, 0xF5, 0xFB)
WHITE     = RGBColor(0xFF, 0xFF, 0xFF)
GRAY      = RGBColor(0x64, 0x74, 0x8B)


def _set_cell_bg(cell, hex_color: str):
    """Set table cell background color via XML."""
    tc = cell._tc
    tcPr = tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hex_color)
    tcPr.append(shd)


def _run(para, text, bold=False, italic=False, color=None, size=None):
    run = para.add_run(text)
    run.bold = bold
    run.italic = italic
    if color:
        run.font.color.rgb = color
    if size:
        run.font.size = Pt(size)
    return run


def _heading(doc, text, level=1, color=NAVY):
    p = doc.add_paragraph()
    p.style = doc.styles["Normal"]
    pf = p.paragraph_format
    pf.space_before = Pt(14 if level == 1 else 8)
    pf.space_after = Pt(4)
    r = p.add_run(text)
    r.bold = True
    r.font.size = Pt(16 if level == 1 else 13 if level == 2 else 11)
    r.font.color.rgb = color
    return p


def _instruction(doc, text):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(2)
    p.paragraph_format.space_after = Pt(2)
    r = p.add_run(text)
    r.italic = True
    r.font.color.rgb = GRAY
    r.font.size = Pt(9)
    return p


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
    return p


def _table_header_row(table, headers, bg="0B3C5D", text_color=WHITE):
    row = table.rows[0]
    for i, hdr in enumerate(headers):
        cell = row.cells[i]
        _set_cell_bg(cell, bg)
        para = cell.paragraphs[0]
        para.paragraph_format.space_before = Pt(2)
        para.paragraph_format.space_after = Pt(2)
        r = para.add_run(hdr)
        r.bold = True
        r.font.color.rgb = text_color
        r.font.size = Pt(9)


def _add_data_row(table, values, bg="FFFFFF", text_color=CHARCOAL, italic=False):
    row = table.add_row()
    for i, val in enumerate(values):
        cell = row.cells[i]
        _set_cell_bg(cell, bg)
        para = cell.paragraphs[0]
        para.paragraph_format.space_before = Pt(2)
        para.paragraph_format.space_after = Pt(2)
        r = para.add_run(val)
        r.font.color.rgb = text_color
        r.font.size = Pt(9)
        r.italic = italic
    return row


def generate(output_path: Path):
    doc = Document()

    # ── Page margins ──────────────────────────────────────────────────────────
    for section in doc.sections:
        section.top_margin    = Inches(0.75)
        section.bottom_margin = Inches(0.75)
        section.left_margin   = Inches(0.9)
        section.right_margin  = Inches(0.9)

    # ════════════════════════════════════════════════════════════════════════
    # COVER BLOCK
    # ════════════════════════════════════════════════════════════════════════
    title_p = doc.add_paragraph()
    title_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title_p.paragraph_format.space_before = Pt(20)
    r = title_p.add_run("WorkGraph Process Document Template")
    r.bold = True
    r.font.size = Pt(22)
    r.font.color.rgb = NAVY

    sub_p = doc.add_paragraph()
    sub_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r2 = sub_p.add_run("Structured template for uploading process documents into WorkGraph")
    r2.font.size = Pt(11)
    r2.font.color.rgb = GRAY
    r2.italic = True

    _divider(doc)

    # ── How to use ────────────────────────────────────────────────────────────
    _heading(doc, "How to Use This Template", level=2, color=AQUA)
    bullets = [
        "Fill in every section below — the WorkGraph LLM reads the full document text.",
        "Keep section headings exactly as written; they guide the AI extraction.",
        "Use the placeholder rows in each table as examples; add/remove rows as needed.",
        "Fields marked [REQUIRED] must be present. Fields marked [OPTIONAL] can be left blank.",
        "Save as .docx and upload via the WorkGraph dashboard.",
    ]
    for b in bullets:
        p = doc.add_paragraph(style="List Bullet")
        r = p.add_run(b)
        r.font.size = Pt(9)
        r.font.color.rgb = CHARCOAL

    doc.add_paragraph()

    # ════════════════════════════════════════════════════════════════════════
    # SECTION 1 — PROCESS OVERVIEW
    # ════════════════════════════════════════════════════════════════════════
    _heading(doc, "SECTION 1 — PROCESS OVERVIEW", level=1)
    _divider(doc)
    _instruction(doc, "Fill in the basic metadata for the process. All fields below are REQUIRED.")

    overview_tbl = doc.add_table(rows=1, cols=2)
    overview_tbl.style = "Table Grid"
    overview_tbl.autofit = True
    _table_header_row(overview_tbl, ["Field", "Value"])
    fields = [
        ("Process Name [REQUIRED]",       "e.g. Provider Credentialing"),
        ("Process ID / Code [REQUIRED]",  "e.g. proc_credentialing_v1  (snake_case, no spaces)"),
        ("Version [REQUIRED]",            "e.g. 1.0"),
        ("Description [REQUIRED]",        "One-paragraph summary of what this process achieves"),
        ("Primary Owner Department",      "e.g. Medical Staff Office"),
        ("Trigger / Initiating Event",    "e.g. New provider application received"),
        ("Expected Outcomes",             "e.g. Provider approved; Provider denied; Deferred"),
    ]
    for i, (f, v) in enumerate(fields):
        bg = "EBF5FB" if i % 2 == 0 else "FFFFFF"
        _add_data_row(overview_tbl, [f, v], bg=bg, italic=True)

    doc.add_paragraph()

    # ════════════════════════════════════════════════════════════════════════
    # SECTION 2 — ROLES & DEPARTMENTS
    # ════════════════════════════════════════════════════════════════════════
    _heading(doc, "SECTION 2 — ROLES & DEPARTMENTS", level=1)
    _divider(doc)
    _instruction(doc, "List every role involved in this process. Add one row per role. [REQUIRED — at least 1 role]")

    roles_tbl = doc.add_table(rows=1, cols=4)
    roles_tbl.style = "Table Grid"
    _table_header_row(roles_tbl, ["Role ID", "Role Name", "Department", "Responsibilities"])
    sample_roles = [
        ("role_coord",   "Credentialing Coordinator", "Medical Staff Office",
         "Collects and validates provider application documents"),
        ("role_medical", "Medical Director",           "Clinical Leadership",
         "Reviews clinical credentials and makes approval decisions"),
        ("role_it",      "IT Specialist",             "Information Technology",
         "Manages system access and EHR provisioning"),
    ]
    for i, row in enumerate(sample_roles):
        bg = "EBF5FB" if i % 2 == 0 else "FFFFFF"
        _add_data_row(roles_tbl, list(row), bg=bg, italic=True)

    doc.add_paragraph()

    # ════════════════════════════════════════════════════════════════════════
    # SECTION 3 — PROCESS PHASES
    # ════════════════════════════════════════════════════════════════════════
    _heading(doc, "SECTION 3 — PROCESS PHASES", level=1)
    _divider(doc)
    _instruction(doc, (
        "A Phase is a major stage of the process (e.g. 'Application Collection', "
        "'Primary Source Verification'). Define all phases here. [REQUIRED — at least 1 phase]"
    ))

    phases_tbl = doc.add_table(rows=1, cols=4)
    phases_tbl.style = "Table Grid"
    _table_header_row(phases_tbl, ["Phase ID", "Phase Name", "Order (1, 2, 3…)", "Description"])
    sample_phases = [
        ("phase_application",    "Application Collection",       "1",
         "Gather all required documents and information from the provider"),
        ("phase_verification",   "Primary Source Verification",  "2",
         "Verify credentials directly with issuing institutions"),
        ("phase_review",         "Committee Review & Decision",  "3",
         "Medical staff committee evaluates and decides on credentialing"),
    ]
    for i, row in enumerate(sample_phases):
        bg = "EBF5FB" if i % 2 == 0 else "FFFFFF"
        _add_data_row(phases_tbl, list(row), bg=bg, italic=True)

    doc.add_paragraph()

    # ════════════════════════════════════════════════════════════════════════
    # SECTION 4 — PROCESS STEPS
    # ════════════════════════════════════════════════════════════════════════
    _heading(doc, "SECTION 4 — PROCESS STEPS", level=1)
    _divider(doc)
    _instruction(doc, (
        "A Step is a specific activity within a phase. "
        "Each step must reference a Phase ID from Section 3. "
        "Add one row per step. [REQUIRED — at least 1 step per phase]"
    ))

    steps_tbl = doc.add_table(rows=1, cols=9)
    steps_tbl.style = "Table Grid"
    _table_header_row(steps_tbl, [
        "Step ID", "Phase ID", "Order", "Step Name",
        "Owner Role ID", "SLA (days)", "Type", "Parallel?", "Description",
    ])
    _instruction(doc, "Type values: manual | automated | decision | review | notification | approval")
    _instruction(doc, "Parallel?: yes | no")

    sample_steps = [
        ("step_collect_app",   "phase_application",  "1", "Collect Provider Application",
         "role_coord",   "5",  "manual",   "no",  "Request and receive the completed provider application form and supporting documents"),
        ("step_verify_license","phase_verification", "1", "Verify Medical License",
         "role_coord",   "10", "manual",   "no",  "Contact state medical board to confirm license status, expiration, and any restrictions"),
        ("step_verify_malprac","phase_verification", "2", "Verify Malpractice Insurance",
         "role_coord",   "3",  "manual",   "yes", "Confirm current malpractice coverage with the insurance carrier"),
        ("step_committee_rev", "phase_review",       "1", "Committee Review",
         "role_medical", "14", "review",   "no",  "Medical staff committee reviews the complete credential file"),
        ("step_final_decision","phase_review",       "2", "Final Credentialing Decision",
         "role_medical", "2",  "approval", "no",  "Medical Director approves, denies, or defers the credentialing request"),
    ]
    for i, row in enumerate(sample_steps):
        bg = "EBF5FB" if i % 2 == 0 else "FFFFFF"
        _add_data_row(steps_tbl, list(row), bg=bg, italic=True)

    doc.add_paragraph()

    # ════════════════════════════════════════════════════════════════════════
    # SECTION 5 — TASKS
    # ════════════════════════════════════════════════════════════════════════
    _heading(doc, "SECTION 5 — TASKS (Sub-activities per Step)", level=1)
    _divider(doc)
    _instruction(doc, (
        "Tasks are granular sub-activities that belong to a Step. "
        "Each task must reference a Step ID from Section 4. [OPTIONAL but recommended]"
    ))

    tasks_tbl = doc.add_table(rows=1, cols=6)
    tasks_tbl.style = "Table Grid"
    _table_header_row(tasks_tbl, [
        "Task ID", "Step ID", "Task Name", "Type", "Conditional?", "Condition (if conditional)",
    ])
    _instruction(doc, "Type values: action | check | communication | system | document")
    _instruction(doc, "Conditional?: yes | no  — if yes, describe when this task applies")

    sample_tasks = [
        ("task_send_app_pkg",    "step_collect_app",   "Send Application Package to Provider",
         "communication", "no",  ""),
        ("task_track_receipt",   "step_collect_app",   "Track Receipt of Completed Application",
         "check",         "no",  ""),
        ("task_check_license_db","step_verify_license","Query State Medical Board Online Database",
         "system",        "no",  ""),
        ("task_request_letter",  "step_verify_license","Request Verification Letter if Online Unavailable",
         "communication", "yes", "Only if online verification is unavailable"),
        ("task_confirm_coverage","step_verify_malprac","Confirm Coverage Dates and Limits",
         "document",      "no",  ""),
    ]
    for i, row in enumerate(sample_tasks):
        bg = "EBF5FB" if i % 2 == 0 else "FFFFFF"
        _add_data_row(tasks_tbl, list(row), bg=bg, italic=True)

    doc.add_paragraph()

    # ════════════════════════════════════════════════════════════════════════
    # SECTION 6 — DECISION POINTS
    # ════════════════════════════════════════════════════════════════════════
    _heading(doc, "SECTION 6 — DECISION POINTS", level=1)
    _divider(doc)
    _instruction(doc, (
        "Decision points are branching conditions within a step (e.g. 'Is the application complete?'). "
        "Each decision references a Step ID. [OPTIONAL]"
    ))

    dec_tbl = doc.add_table(rows=1, cols=5)
    dec_tbl.style = "Table Grid"
    _table_header_row(dec_tbl, [
        "Decision ID", "Step ID", "Condition / Question",
        "Outcome Label", "Next Step ID (or TERMINAL)",
    ])
    sample_decisions = [
        ("dec_app_complete", "step_collect_app",
         "Is the application complete?", "Yes — Complete",    "step_verify_license"),
        ("dec_app_complete", "step_collect_app",
         "Is the application complete?", "No — Incomplete",   "step_collect_app"),
        ("dec_final",        "step_final_decision",
         "Credentialing decision?",      "Approved",          "TERMINAL: Approved"),
        ("dec_final",        "step_final_decision",
         "Credentialing decision?",      "Denied",            "TERMINAL: Denied"),
        ("dec_final",        "step_final_decision",
         "Credentialing decision?",      "Deferred",          "step_committee_rev"),
    ]
    for i, row in enumerate(sample_decisions):
        bg = "EBF5FB" if i % 2 == 0 else "FFFFFF"
        _add_data_row(dec_tbl, list(row), bg=bg, italic=True)

    doc.add_paragraph()

    # ════════════════════════════════════════════════════════════════════════
    # SECTION 7 — SLA HIGHLIGHTS
    # ════════════════════════════════════════════════════════════════════════
    _heading(doc, "SECTION 7 — SLA HIGHLIGHTS", level=1)
    _divider(doc)
    _instruction(doc, (
        "List any steps that have strict SLA targets worth calling out separately. [OPTIONAL]"
    ))

    sla_tbl = doc.add_table(rows=1, cols=3)
    sla_tbl.style = "Table Grid"
    _table_header_row(sla_tbl, ["Step ID", "Step Name", "SLA (days)"])
    sample_sla = [
        ("step_verify_license", "Verify Medical License",    "10"),
        ("step_committee_rev",  "Committee Review",          "14"),
    ]
    for i, row in enumerate(sample_sla):
        bg = "EBF5FB" if i % 2 == 0 else "FFFFFF"
        _add_data_row(sla_tbl, list(row), bg=bg, italic=True)

    doc.add_paragraph()

    # ════════════════════════════════════════════════════════════════════════
    # SECTION 8 — COMPLIANCE & REGULATORY NOTES
    # ════════════════════════════════════════════════════════════════════════
    _heading(doc, "SECTION 8 — COMPLIANCE & REGULATORY NOTES", level=1)
    _divider(doc)
    _instruction(doc, "List any regulations, standards, or policies this process must comply with. [OPTIONAL]")

    comp_tbl = doc.add_table(rows=1, cols=2)
    comp_tbl.style = "Table Grid"
    _table_header_row(comp_tbl, ["Rule / Standard", "Description"])
    sample_comp = [
        ("NCQA Credentialing Standards",
         "Must complete primary source verification within 180 days of application"),
        ("State Medical Practice Act",
         "License must be verified with the issuing state board directly"),
        ("HIPAA",
         "Provider personal data handled during credentialing must be protected"),
    ]
    for i, row in enumerate(sample_comp):
        bg = "EBF5FB" if i % 2 == 0 else "FFFFFF"
        _add_data_row(comp_tbl, list(row), bg=bg, italic=True)

    doc.add_paragraph()

    # ════════════════════════════════════════════════════════════════════════
    # FOOTER NOTE
    # ════════════════════════════════════════════════════════════════════════
    _divider(doc)
    note = doc.add_paragraph()
    note.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = note.add_run(
        "WorkGraph  |  Process Document Template  |  "
        "Upload this completed document via the WorkGraph dashboard to auto-generate your process graph."
    )
    r.font.size = Pt(8)
    r.font.color.rgb = GRAY
    r.italic = True

    output_path.parent.mkdir(parents=True, exist_ok=True)
    doc.save(str(output_path))
    print(f"Template saved to: {output_path}")


if __name__ == "__main__":
    root = Path(__file__).parent.parent.parent
    out = root / "Templates" / "Process_Document_Template.docx"
    generate(out)
