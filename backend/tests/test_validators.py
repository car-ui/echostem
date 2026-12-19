"""Unit tests for EchoSTEM Deterministic Verification Gate (NetworkX, SymPy, Confidence)."""
from __future__ import annotations

from app.models.schemas import (
    BilingualText,
    DiagramEdge,
    DiagramGraph,
    DiagramNode,
    EquationNode,
    EquationTree,
)
from app.services.pack_store import pack_store
from app.services.validator_service import (
    validate_diagram_graph,
    validate_equation_tree,
    validate_plot_series,
)


def test_all_golden_ncert_packs_pass_validation():
    pack_store.reload()
    packs = pack_store.list_packs()
    ids = {p.id for p in packs}
    assert {"ncert-10-electricity", "ncert-10-life-processes", "ncert-10-quadratic-equations"}.issubset(ids)

    for pack in packs:
        assert pack.elements
        for el in pack.elements:
            assert el.validation.schema_valid is True
            if el.type == "diagram_graph":
                assert el.validation.dangling_edges == 0
                assert el.validation.connected_components == 1
                assert all(e.edge_type for e in el.edges)
            elif el.type == "equation_tree":
                assert el.validation.sympy_parseable is True
                assert el.validation.node_count >= 3
            elif el.type == "plot_series":
                assert el.validation.monotonic_x is True
                assert el.validation.landmark_count >= 2


def test_diagram_validator_prunes_dangling_edges_and_flags_low_confidence():
    graph = DiagramGraph(
        id="test-graph",
        title=BilingualText(en="Test Circuit", hi="परीक्षण परिपथ"),
        summary=BilingualText(en="Summary", hi="सारांश"),
        static_alt_text=BilingualText(en="Alt", hi="ऑल्ट"),
        nodes=[
            DiagramNode(
                id="n1",
                label=BilingualText(en="Battery", hi="बैटरी"),
                description=BilingualText(en="6V", hi="6V"),
                x=0.2,
                y=0.5,
                confidence=0.95,
            ),
            DiagramNode(
                id="n2",
                label=BilingualText(en="Faint Resistor", hi="हल्का प्रतिरोधक"),
                description=BilingualText(en="10 Ohm", hi="10 ओम"),
                x=0.8,
                y=0.5,
                confidence=0.65,
            ),
        ],
        edges=[
            DiagramEdge(**{"from": "n1", "to": "n2", "edge_type": "electrical_connection", "relation": BilingualText(en="drives", hi="चलाती है")}),
            DiagramEdge(**{"from": "n2", "to": "ghost_node", "edge_type": "electrical_connection", "relation": BilingualText(en="broken", hi="टूटा")}),
        ],
    )

    validated = validate_diagram_graph(graph)
    assert validated.validation.dangling_edges == 1
    assert len(validated.edges) == 1
    assert "n2" in validated.validation.low_confidence_nodes
    assert validated.nodes[1].needs_review is True


def test_equation_validator_verifies_sympy_and_catches_invalid_syntax():
    valid_eq = EquationTree(
        id="eq-ok",
        title=BilingualText(en="Ohm's Law", hi="ओम का नियम"),
        latex="V = I R",
        sympy_raw="Eq(V, I*R)",
        summary=BilingualText(en="Voltage equals current times resistance", hi="विभवांतर बराबर धारा गुणा प्रतिरोध"),
        static_alt_text=BilingualText(en="V equals I R", hi="V बराबर IR"),
        root=EquationNode(
            id="r",
            kind="equality",
            label=BilingualText(en="V = IR", hi="V = IR"),
            spoken=BilingualText(en="V equals I times R", hi="V बराबर I गुणा R"),
        ),
    )
    res_ok = validate_equation_tree(valid_eq)
    assert res_ok.validation.sympy_parseable is True

    bad_eq = valid_eq.model_copy(deep=True)
    bad_eq.sympy_raw = "Eq(V, ??? broken +++"
    res_bad = validate_equation_tree(bad_eq)
    assert res_bad.validation.sympy_parseable is False
    assert res_bad.needs_review is True

    # General physics symbols outside the old 28-name whitelist should parse cleanly
    for expr in ["Eq(E, m*c**2)", "Eq(F, k*q1*q2/r**2)", "Eq(L, m*v*r)"]:
        eq = valid_eq.model_copy(deep=True)
        eq.sympy_raw = expr
        res = validate_equation_tree(eq)
        assert res.validation.sympy_parseable is True, f"Failed to parse {expr}: {res.validation.warnings}"


def test_plot_validator_detects_unsorted_x_before_sorting():
    from app.models.schemas import PlotAxis, PlotPoint, PlotSeries

    plot = PlotSeries(
        id="unsorted-plot",
        title=BilingualText(en="Test", hi="परीक्षण"),
        x_axis=PlotAxis(label=BilingualText(en="x", hi="x"), min=0, max=4),
        y_axis=PlotAxis(label=BilingualText(en="y", hi="y"), min=0, max=4),
        points=[PlotPoint(x=3, y=3), PlotPoint(x=1, y=1)],
        trend_summary=BilingualText(en="Linear", hi="रैखिक"),
        static_alt_text=BilingualText(en="Alt", hi="ऑल्ट"),
    )
    validated = validate_plot_series(plot)
    assert validated.validation.monotonic_x is False
    assert [p.x for p in validated.points] == [1, 3]


def test_plot_validator_flags_invalid_root_landmark():
    from app.models.schemas import PlotAxis, PlotPoint, PlotSeries

    plot = PlotSeries(
        id="bad-root-plot",
        title=BilingualText(en="Bad Root", hi="गलत मूल"),
        x_axis=PlotAxis(label=BilingualText(en="x", hi="x"), min=-2, max=4),
        y_axis=PlotAxis(label=BilingualText(en="y", hi="y"), min=-5, max=5),
        points=[
            PlotPoint(x=-1, y=2.0, landmark=BilingualText(en="Claimed root", hi="मूल"), landmark_kind="root"),
            PlotPoint(x=2, y=3.0),
        ],
        trend_summary=BilingualText(en="Test", hi="परीक्षण"),
        static_alt_text=BilingualText(en="Alt", hi="ऑल्ट"),
    )
    validated = validate_plot_series(plot)
    assert any("root" in w for w in validated.validation.warnings)
