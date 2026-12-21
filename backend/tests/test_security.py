"""sympy_raw may come from an LLM, so it must never reach eval() unchecked."""
from __future__ import annotations

import pytest

from app.models.schemas import BilingualText, EquationNode, EquationTree
from app.services.validator_service import validate_equation_tree


def _eq(raw: str) -> EquationTree:
    return EquationTree(
        id="e",
        title=BilingualText(en="t", hi="t"),
        latex="x",
        sympy_raw=raw,
        summary=BilingualText(en="s", hi="s"),
        static_alt_text=BilingualText(en="a", hi="a"),
        root=EquationNode(
            id="r",
            kind="equality",
            label=BilingualText(en="l", hi="l"),
            spoken=BilingualText(en="s", hi="s"),
        ),
    )


@pytest.mark.parametrize(
    "payload",
    [
        "__import__('os').system('echo pwned')",
        "open('secrets.txt').read()",
        "[c for c in ().__class__.__bases__]",
        "x.__class__",
        "Eq(x, lambda: 1)",
        "'a' + 'b'",
        "Eq(x, True + 1)",
        "x**999",
        "2**(2**(2**12))",
    ],
)
def test_malicious_sympy_raw_is_rejected(payload):
    result = validate_equation_tree(_eq(payload))
    assert result.validation.sympy_parseable is False
    assert result.needs_review is True


def test_legit_expressions_still_verify():
    for ok in ["Eq(x, (-b + sqrt(b**2 - 4*a*c)) / (2*a))", "Eq(V, I*R)", "Eq(1/Rp, 1/R1 + 1/R2)"]:
        assert validate_equation_tree(_eq(ok)).validation.sympy_parseable is True
