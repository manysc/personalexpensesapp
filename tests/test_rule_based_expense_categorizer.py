import pandas as pd

from personal_expenses_app.core.rule_based_expense_categorizer import RuleBasedExpenseCategorizer


def _categorize(categorizer, description):
    df = pd.DataFrame(
        [{"Date": "2026-09-04", "Bank": "chase", "Description": description, "Debit": None, "Credit": 1.0}]
    )
    return categorizer.categorize_expenses(df)["Category"].iloc[0]


def test_default_categories_classify_veronica_zelle_as_real_state():
    result = _categorize(RuleBasedExpenseCategorizer(), "Zelle Payment From Veronica Flores 123")
    assert result == "Real State"


def test_custom_categories_override_defaults():
    categorizer = RuleBasedExpenseCategorizer({"Real State": ["Payment From Someone"], "Other Cat": ["WALMART"]})
    assert _categorize(categorizer, "Zelle Payment From Someone Else") == "Real State"
    assert _categorize(categorizer, "WALMART #123") == "Other Cat"


def test_empty_custom_categories_fall_back_to_defaults():
    assert _categorize(RuleBasedExpenseCategorizer({}), "WALMART #123") == "Groceries"


def test_categorize_is_case_sensitive_and_first_match_wins():
    categorizer = RuleBasedExpenseCategorizer({"Car Maintenance": ["RUBEN,IBARRA"], "Shopping": ["MERCADO"]})
    assert categorizer.categorize("PAGO A Mercado Pago W AL BENEF. RUBEN,IBARRA/TORRES") == "Car Maintenance"
    assert categorizer.categorize("PAGO A Mercado Pago W") == "Other"
    assert categorizer.categorize("MERCADO LIBRE") == "Shopping"


def test_keyword_reapply_never_touches_overridden_expenses():
    categorizer = RuleBasedExpenseCategorizer({"Shopping": ["MERCADO", "SHOE CARNIVAL"]})
    expenses = [
        (1, "MERCADO PAGO", "Car Maintenance", True),   # set by hand
        (2, "SHOE CARNIVAL #0466", "Other", True),       # set by hand
        (3, "SHOE CARNIVAL #0466", "Other", False),
    ]
    assert categorizer.plan_keyword_reapply(expenses, ["SHOE CARNIVAL"], "Shopping") == [(3, "Shopping")]


def test_keyword_reapply_only_looks_at_changed_keywords_case_sensitively():
    categorizer = RuleBasedExpenseCategorizer({"Shopping": ["MERCADO", "BATEY"]})
    expenses = [
        (1, "MERCADO LIBRE", "Groceries", False),  # matches an unchanged keyword: left alone
        (2, "Batey Puerto Rican", "Other", False),  # different case: no match
        (3, "TST* BATEY", "Other", False),
    ]
    assert categorizer.plan_keyword_reapply(expenses, ["BATEY"], "Shopping") == [(3, "Shopping")]


def test_keyword_reapply_keeps_category_order():
    categorizer = RuleBasedExpenseCategorizer({"Restaurants": ["TACO"], "Shopping": ["TACO BELL MERCH"]})
    expenses = [(1, "TACO BELL MERCH STORE", "Other", False)]
    assert categorizer.plan_keyword_reapply(expenses, ["TACO BELL MERCH"], "Shopping") == [(1, "Restaurants")]


def test_removed_keyword_moves_expenses_out_of_the_category():
    categorizer = RuleBasedExpenseCategorizer({"Groceries": ["WALMART"], "Shopping": ["TARGET"]})
    expenses = [
        (1, "WALMART #123", "Shopping", False),  # WALMART was just removed from Shopping
        (2, "TARGET 0042", "Shopping", False),
    ]
    assert categorizer.plan_keyword_reapply(expenses, ["WALMART"], "Shopping") == [(1, "Groceries")]


def test_no_changed_keywords_means_no_changes():
    categorizer = RuleBasedExpenseCategorizer({"Shopping": ["TARGET"]})
    assert categorizer.plan_keyword_reapply([(1, "TARGET", "Other", False)], [], "Shopping") == []
