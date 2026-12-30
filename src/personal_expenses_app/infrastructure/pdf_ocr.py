"""Reading PDF pages that hold no text, with the OCR engine built into Windows.

"Print to PDF" draws every letter as an outline, so such a statement looks normal but has
no text to extract. Its pages are rendered and recognized instead. OCR can misread, which
is why a statement's transactions are always checked against the totals it prints.
"""

from __future__ import annotations

import asyncio
import re
import sys
from typing import NamedTuple, Sequence

import pypdfium2 as pdfium

# Pixels per PDF point. More is not better: at 3 and above the engine starts splitting
# dates ("18/1 1/2026") and hyphenating words ("DINE-RO") in statement-sized type.
_RENDER_SCALE = 2.5
# Words whose centers are at most this many points apart vertically are on the same line.
_LINE_TOLERANCE = 4.0
_LANGUAGE = "en-US"

# "$1 ,850.oo", "$12 , 345.00"
_AMOUNT = re.compile(r"\$\s?\d{1,3}(?:\s?,\s?[\doO]{3})*\s?\.\s?[\doO]{2}(?!\w)")
# "1 8/11/2026", "18/1 1/2026", "20/11 /2026"
_DATE = re.compile(r"(?<!\S)\d\s?\d\s?/\s?\d\s?\d\s?/\s?\d{4}(?!\S)")


class OcrUnavailable(RuntimeError):
    """This computer has no OCR engine to read the PDF with."""


class Word(NamedTuple):
    """A recognized word: its text, left edge and vertical center, in PDF points."""

    text: str
    left: float
    middle: float


def words_to_text(words: Sequence[Word]) -> str:
    """Lay words out in lines, left to right, as text extraction would return them."""
    lines: list[list[Word]] = []
    for word in sorted(words, key=lambda w: w.middle):
        if lines and word.middle - lines[-1][-1].middle <= _LINE_TOLERANCE:
            lines[-1].append(word)
        else:
            lines.append([word])
    return "\n".join(
        _repair_numbers(" ".join(word.text for word in sorted(line, key=lambda w: w.left))) for line in lines
    )


def _repair_numbers(line: str) -> str:
    """Undo the spaces and letter o's that OCR puts into amounts and dates."""
    line = _AMOUNT.sub(lambda m: re.sub(r"\s", "", m.group()).replace("o", "0").replace("O", "0"), line)
    return _DATE.sub(lambda m: re.sub(r"\s", "", m.group()), line)


def recognize_page_texts(pdf_bytes: bytes) -> list[str]:
    """Return the recognized text of every page of a PDF, in order."""
    if sys.platform != "win32":
        raise OcrUnavailable("reading it needs the OCR engine of Windows")
    pdf = pdfium.PdfDocument(pdf_bytes)
    try:
        return asyncio.run(_recognize(pdf))
    finally:
        pdf.close()


async def _recognize(pdf: pdfium.PdfDocument) -> list[str]:
    from winrt.windows.globalization import Language
    from winrt.windows.graphics.imaging import BitmapPixelFormat, SoftwareBitmap
    from winrt.windows.media.ocr import OcrEngine
    from winrt.windows.security.cryptography import CryptographicBuffer

    engine = OcrEngine.try_create_from_language(Language(_LANGUAGE))
    if engine is None:
        raise OcrUnavailable(f"the {_LANGUAGE} OCR language is not installed in Windows")

    page_texts = []
    for page in pdf:
        image = page.render(scale=_RENDER_SCALE).to_pil().convert("RGBA")
        bitmap = SoftwareBitmap.create_copy_from_buffer(
            CryptographicBuffer.create_from_byte_array(image.tobytes()),
            BitmapPixelFormat.RGBA8,
            image.width,
            image.height,
        )
        result = await engine.recognize_async(bitmap)
        page_texts.append(words_to_text([
            Word(
                word.text,
                word.bounding_rect.x / _RENDER_SCALE,
                (word.bounding_rect.y + word.bounding_rect.height / 2) / _RENDER_SCALE,
            )
            for line in result.lines
            for word in line.words
        ]))
    return page_texts
