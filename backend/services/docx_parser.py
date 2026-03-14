"""Extracts structured text from .docx files for LLM processing."""

import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path


_W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"


def _iter_paragraphs(root: ET.Element) -> list[str]:
    """Extract paragraphs preserving structure from document XML."""
    paragraphs = []
    body = root.find(f"{{{_W_NS}}}body")
    if body is None:
        return paragraphs

    for para in body.iter(f"{{{_W_NS}}}p"):
        runs = [
            el.text
            for el in para.iter(f"{{{_W_NS}}}t")
            if el.text
        ]
        text = "".join(runs).strip()
        if text:
            paragraphs.append(text)

    return paragraphs


def extract_text_from_docx(file_path: str | Path) -> str:
    """
    Extract full text from a .docx file.

    Returns a single string with paragraphs separated by newlines.
    """
    file_path = Path(file_path)
    if not file_path.exists():
        raise FileNotFoundError(f"File not found: {file_path}")
    if file_path.suffix.lower() != ".docx":
        raise ValueError(f"Expected .docx file, got: {file_path.suffix}")

    with zipfile.ZipFile(file_path, "r") as zf:
        if "word/document.xml" not in zf.namelist():
            raise ValueError("Invalid .docx: word/document.xml not found")
        xml_bytes = zf.read("word/document.xml")

    root = ET.fromstring(xml_bytes)
    paragraphs = _iter_paragraphs(root)
    return "\n".join(paragraphs)


def extract_text_from_bytes(content: bytes, filename: str = "upload.docx") -> str:
    """
    Extract full text from .docx bytes (from an uploaded file).
    """
    import io

    if not filename.lower().endswith(".docx"):
        raise ValueError(f"Expected .docx file, got: {filename}")

    with zipfile.ZipFile(io.BytesIO(content), "r") as zf:
        if "word/document.xml" not in zf.namelist():
            raise ValueError("Invalid .docx: word/document.xml not found")
        xml_bytes = zf.read("word/document.xml")

    root = ET.fromstring(xml_bytes)
    paragraphs = _iter_paragraphs(root)
    return "\n".join(paragraphs)
