"""PDF text extraction, kept apart from statement parsing.

Extracting text with pdfplumber is CPU-bound and takes about 90% of an import, so it lives
in its own dependency-light module: worker processes can import it cheaply, and the bank
parsers can be exercised with plain strings instead of PDFs.
"""

from __future__ import annotations

import io
import logging

import pdfplumber

from personal_expenses_app.infrastructure.pdf_ocr import OcrUnavailable, recognize_page_texts

logger = logging.getLogger(__name__)


def extract_page_texts(pdf_bytes: bytes) -> list[str]:
    """Return the text of every page of a PDF, in order ("" for a page without text).

    A PDF without any text at all (scanned, or saved with "Print to PDF") is read with OCR.
    """
    page_texts = []
    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        for page in pdf.pages:
            page_texts.append(page.extract_text() or "")
            page.close()  # Drop the page's cached layout objects; they dwarf the text.
    if page_texts and not any(text.strip() for text in page_texts):
        try:
            return recognize_page_texts(pdf_bytes)
        except OcrUnavailable as reason:
            logger.warning("PDF has no text and cannot be recognized: %s", reason)
    return page_texts
