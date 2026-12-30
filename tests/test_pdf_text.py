"""PDF text extraction and its OCR fallback for PDFs that hold no text."""

import io
import sys

import pytest
from PIL import Image, ImageDraw, ImageFont

from personal_expenses_app.infrastructure import pdf_text
from personal_expenses_app.infrastructure.pdf_ocr import OcrUnavailable, Word, words_to_text


def picture_pdf(text: str) -> bytes:
    """Return a one-page Letter PDF showing ``text`` as a picture, with no text in it."""
    image = Image.new("RGB", (1700, 2200), "white")
    ImageDraw.Draw(image).text((150, 200), text, fill="black", font=ImageFont.load_default(size=34))
    pdf = io.BytesIO()
    image.save(pdf, "PDF", resolution=200)
    return pdf.getvalue()


def test_words_are_laid_out_in_lines():
    words = [
        Word("$1,850.00", 300, 101.5), Word("EJEMPLO", 480, 115), Word("DEPOSITO", 110, 100), Word("08/11/2026", 40, 99),
    ]

    assert words_to_text(words) == "08/11/2026 DEPOSITO $1,850.00\nEJEMPLO"


@pytest.mark.parametrize(
    "recognized, repaired",
    [
        ("(-) $1 ,850.oo APP", "(-) $1,850.00 APP"),
        ("(+) $12 , 345.00 BANCO", "(+) $12,345.00 BANCO"),
        ("1 8/11/2026 ENVIO", "18/11/2026 ENVIO"),
        ("18/1 1/2026 ENVIO", "18/11/2026 ENVIO"),
        ("$4,321.05 x 23 dias", "$4,321.05 x 23 dias"),
        ("0123 SUCURSAL 10", "0123 SUCURSAL 10"),
    ],
)
def test_numbers_split_by_ocr_are_repaired(recognized, repaired):
    assert words_to_text([Word(recognized, 0, 0)]) == repaired


@pytest.mark.skipif(sys.platform != "win32", reason="uses the OCR engine of Windows")
def test_pdf_without_text_is_recognized():
    [text] = pdf_text.extract_page_texts(picture_pdf("DEPOSITO EN EFECTIVO $5,250.00"))

    assert text == "DEPOSITO EN EFECTIVO $5,250.00"


def test_pdf_without_text_is_empty_when_there_is_no_ocr(monkeypatch):
    def unavailable(pdf_bytes):
        raise OcrUnavailable("no engine")

    monkeypatch.setattr(pdf_text, "recognize_page_texts", unavailable)

    assert pdf_text.extract_page_texts(picture_pdf("DEPOSITO")) == [""]
