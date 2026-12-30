"""Banco Azteca account statements (amounts in Mexican pesos, converted to US dollars).

Deposits and withdrawals are listed in separate tables with the columns
``Fecha | Concepto | Monto de la Operación | Lugar o Canal de Operación``. Concept and
place can wrap onto the next line::

    Total Depósitos del mes
    Fecha Concepto Monto de la Operación
    08/03/2026 DEPOSITO EN EFECTIVO (+) $1,850.00 0123 SUCURSAL
    EJEMPLO
    Total $1,850.00

The first page's summary totals the period's movements, which the transactions are checked
against (in pesos)::

    ( + ) Depósitos del Periodo + $1,850.00
    ( - ) Retiros del Periodo - $925.00

Statements saved with "Print to PDF" have no text and are read with OCR (see pdf_ocr),
which gets accented letters wrong; the patterns below don't depend on them.
"""

from __future__ import annotations

import re
from typing import Optional, Sequence

from personal_expenses_app.infrastructure.banamex_file_loader import PESOS_PER_DOLLAR
from personal_expenses_app.infrastructure.statement_loader import StatementLoader, Transaction, parse_amount
from personal_expenses_app.infrastructure.statement_period import StatementPeriod
from personal_expenses_app.infrastructure.statement_reconciliation import StatementTotals

_DEPOSITS_SECTION = re.compile(r"^Total\s+Dep\S+\s+del\s+mes", re.IGNORECASE)
_WITHDRAWALS_SECTION = re.compile(r"^Total\s+de\s+Retiros\s+del\s+mes", re.IGNORECASE)
_TABLE_HEADER = re.compile(r"^Fecha\s+Concepto\s+Monto", re.IGNORECASE)
# The table's own total, or the notice that it goes on (after a new header) on the next page.
_TABLE_END = re.compile(r"^(?:Total\b|Contin\S+\s+en\s+la\s+siguiente)", re.IGNORECASE)
_TRANSACTION = re.compile(
    r"^(\d{2})/(\d{2})/\d{4}\s+(.+?)\s*(?:\(\s*[+-]\s*\)\s*)?\$\s?([\d,]+\.\d{2})\s*(.*)$"
)
# "BANCO AZTECA", "APP BANCO AZTECA": says nothing about the transaction, unlike a branch.
_BANK_CHANNEL = re.compile(r"BANCO\s+AZTECA$")

_DEPOSITS_TOTAL = re.compile(r"Dep\S+\s+del\s+Periodo[^\d$]*\$\s?([\d,]+\.\d{2})", re.IGNORECASE)
_WITHDRAWALS_TOTAL = re.compile(r"Retiros\s+del\s+Periodo[^\d$]*\$\s?([\d,]+\.\d{2})", re.IGNORECASE)


class AztecaFileLoader(StatementLoader):
    bank = "azteca"
    currency = "MXN"

    def _parse_transactions(self, page_texts: Sequence[str], period: StatementPeriod) -> list[Transaction]:
        transactions: list[Transaction] = []
        amount_field = None  # "credit" or "debit", from the section being read.
        in_table = False
        can_continue = False  # Whether the previous line was part of a transaction.

        for line in (line.strip() for text in page_texts for line in text.split("\n")):
            if _DEPOSITS_SECTION.match(line):
                amount_field, in_table = "credit", False
            elif _WITHDRAWALS_SECTION.match(line):
                amount_field, in_table = "debit", False
            elif _TABLE_HEADER.match(line):
                in_table, can_continue = amount_field is not None, False
            elif not in_table or not line:
                continue
            elif _TABLE_END.match(line):
                in_table = False
            elif match := _TRANSACTION.match(line):
                day, month, concept, amount, place = match.groups()
                description = concept if _BANK_CHANNEL.search(place) else f"{concept} {place}".strip()
                transactions.append(
                    Transaction(int(month), int(day), description, **{amount_field: parse_amount(amount)})
                )
                can_continue = True
            elif can_continue:
                last = transactions[-1]
                transactions[-1] = last._replace(description=f"{last.description} {line}")
        return transactions

    def _printed_totals(self, page_texts: Sequence[str]) -> Optional[StatementTotals]:
        text = "\n".join(page_texts)
        deposits = _DEPOSITS_TOTAL.search(text)
        withdrawals = _WITHDRAWALS_TOTAL.search(text)
        if not deposits or not withdrawals:
            return None
        return StatementTotals(
            debits=parse_amount(withdrawals.group(1)), credits=parse_amount(deposits.group(1))
        )

    def _to_dollars(self, amount: float) -> float:
        return round(amount / PESOS_PER_DOLLAR, 2)
