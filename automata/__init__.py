"""Automata theory algorithms: DFA, NFA and NFA to DFA subset construction.

Three independent pieces: the DFA model, the NFA model (with epsilon
transitions) and the subset construction that turns the second into the first.
Each of them produces the node/edge graph data a visualisation needs, without
depending on any renderer.

    >>> from automata import EPSILON, NFA, convert_nfa_to_dfa
    >>> nfa = NFA(
    ...     states=["q0", "q1", "q2"],
    ...     alphabet=["a", "b"],
    ...     start_state="q0",
    ...     final_states=["q2"],
    ...     transitions={
    ...         ("q0", "a"): {"q0", "q1"},
    ...         ("q0", EPSILON): {"q1"},
    ...         ("q1", "b"): {"q2"},
    ...     },
    ... )
    >>> sorted(nfa.epsilon_closure(["q0"]))
    ['q0', 'q1']
    >>> convert_nfa_to_dfa(nfa).dfa.states
    ('{q0,q1}', '{q2}')
"""

from .core import (
    EPSILON,
    EPSILON_LABEL,
    AutomatonGraph,
    AutomatonValidationError,
    GraphEdge,
    GraphNode,
    NFASymbol,
    State,
    Symbol,
    ValidationIssue,
    ValidationResult,
    build_graph,
    is_epsilon,
    symbol_label,
)
from .dfa import DEFAULT_TRAP_STATE, DFA
from .nfa import NFA
from .subset_construction import (
    DEAD_STATE_LABEL,
    ConversionResult,
    SubsetMove,
    SubsetStep,
    convert_nfa_to_dfa,
    format_state_set,
)
from .validation import normalise_targets, validate_dfa, validate_nfa
from .visualize import render, to_dot

__all__ = [
    "AutomatonGraph",
    "AutomatonValidationError",
    "ConversionResult",
    "DEAD_STATE_LABEL",
    "DEFAULT_TRAP_STATE",
    "DFA",
    "EPSILON",
    "EPSILON_LABEL",
    "GraphEdge",
    "GraphNode",
    "NFA",
    "NFASymbol",
    "State",
    "SubsetMove",
    "SubsetStep",
    "Symbol",
    "ValidationIssue",
    "ValidationResult",
    "build_graph",
    "convert_nfa_to_dfa",
    "format_state_set",
    "is_epsilon",
    "normalise_targets",
    "render",
    "symbol_label",
    "to_dot",
    "validate_dfa",
    "validate_nfa",
]

__version__ = "1.0.0"
