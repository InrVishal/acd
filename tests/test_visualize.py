"""Unit tests for the DOT export used by the notebook."""

from automata import EPSILON, NFA, DFA, to_dot

DFA_EXAMPLE = DFA(
    states=["q0", "q1"],
    alphabet=["0", "1"],
    start_state="q0",
    final_states=["q1"],
    transitions={
        ("q0", "0"): "q0",
        ("q0", "1"): "q1",
        ("q1", "0"): "q1",
        ("q1", "1"): "q1",
    },
)

NFA_EXAMPLE = NFA(
    states=["p", "r"],
    alphabet=["a"],
    start_state="p",
    final_states=["r"],
    transitions={("p", "a"): {"p", "r"}, ("p", EPSILON): {"r"}},
)


def test_dfa_dot_source():
    assert to_dot(DFA_EXAMPLE.to_graph()) == "\n".join(
        [
            "digraph DFA {",
            "  rankdir=LR;",
            '  __start__ [shape=none, label=""];',
            '  "q0" [shape=circle, label="q0"];',
            '  "q1" [shape=doublecircle, label="q1"];',
            '  __start__ -> "q0";',
            '  "q0" -> "q0" [label="0"];',
            '  "q0" -> "q1" [label="1"];',
            '  "q1" -> "q1" [label="0, 1"];',
            "}",
        ]
    )


def test_epsilon_edges_are_dashed():
    dot = to_dot(NFA_EXAMPLE.to_graph())
    assert "digraph NFA {" in dot
    assert '"p" -> "r" [label="a, ε", style=dashed];' in dot
    assert '"p" -> "p" [label="a"];' in dot
    assert '__start__ -> "p";' in dot


def test_rankdir_is_configurable():
    assert "rankdir=TB;" in to_dot(DFA_EXAMPLE.to_graph(), rankdir="TB")


def test_quotes_are_escaped_in_state_names():
    dfa = DFA(
        states=['a"b'],
        alphabet=["x"],
        start_state='a"b',
        final_states=[],
        transitions={('a"b', "x"): 'a"b'},
    )
    assert '"a\\"b" [shape=circle' in to_dot(dfa.to_graph())
