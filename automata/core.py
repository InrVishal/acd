"""Core data types shared by every automaton in this package.

The model is intentionally plain data: an automaton is defined by the usual
5-tuple (states, alphabet, start state, final states, transitions), and the
graph types below are what a visualisation consumes.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Iterable, List, Optional, Sequence, Tuple

# A state identifier, e.g. "q0".
State = str

# A symbol of the input alphabet, e.g. "a".
Symbol = str

# The empty-string transition of an NFA.
#
# Epsilon is modelled as ``None`` rather than as a reserved character, so that
# no printable symbol is stolen from the alphabet. ``EPSILON_LABEL`` is used
# for display only.
EPSILON: None = None
EPSILON_LABEL = "ε"

# Anything that may label an NFA transition: a real symbol or epsilon.
NFASymbol = Optional[Symbol]


def is_epsilon(symbol: NFASymbol) -> bool:
    """True when the transition label is the empty string."""
    return symbol is EPSILON


def symbol_label(symbol: NFASymbol) -> str:
    """Display label of a transition symbol (the epsilon label for None)."""
    return EPSILON_LABEL if is_epsilon(symbol) else str(symbol)


@dataclass(frozen=True)
class ValidationIssue:
    """A single reason why a definition was rejected."""

    code: str
    message: str

    def __str__(self) -> str:  # pragma: no cover - trivial formatting
        return f"{self.code}: {self.message}"


@dataclass(frozen=True)
class ValidationResult:
    """Outcome of validating a definition."""

    valid: bool
    errors: Tuple[ValidationIssue, ...] = ()

    @property
    def codes(self) -> List[str]:
        """The error codes, in the order they were reported."""
        return [issue.code for issue in self.errors]


class AutomatonValidationError(ValueError):
    """Raised when a DFA or NFA is built from an invalid definition."""

    def __init__(self, kind: str, errors: Sequence[ValidationIssue]) -> None:
        detail = "\n".join(f"- {issue}" for issue in errors)
        super().__init__(f"Invalid {kind} definition:\n{detail}")
        self.kind = kind
        self.errors: Tuple[ValidationIssue, ...] = tuple(errors)


@dataclass(frozen=True)
class GraphNode:
    """A drawable state."""

    id: State
    label: str
    is_start: bool
    is_final: bool


@dataclass(frozen=True)
class GraphEdge:
    """A drawable directed transition, possibly carrying several symbols."""

    id: str
    source: State
    target: State
    #: Every symbol leading from source to target, in alphabet order, epsilon last.
    symbols: Tuple[str, ...]
    #: ``symbols`` joined for display, e.g. ``"a, b"``.
    label: str
    is_self_loop: bool
    has_epsilon: bool


@dataclass(frozen=True)
class AutomatonGraph:
    """Nodes and edges of one automaton, ready to be laid out and drawn."""

    kind: str
    nodes: Tuple[GraphNode, ...]
    edges: Tuple[GraphEdge, ...]
    start_state: State
    final_states: Tuple[State, ...]

    def to_dict(self) -> dict:
        """Plain JSON-serialisable form, for a renderer in any language."""
        return {
            "kind": self.kind,
            "nodes": [vars(node) for node in self.nodes],
            "edges": [vars(edge) | {"symbols": list(edge.symbols)} for edge in self.edges],
            "startState": self.start_state,
            "finalStates": list(self.final_states),
        }


@dataclass
class _MergedEdge:
    source: State
    target: State
    symbols: List[str] = field(default_factory=list)
    has_epsilon: bool = False


def build_graph(
    kind: str,
    states: Sequence[State],
    start_state: State,
    final_states: Iterable[State],
    edges: Iterable[Tuple[State, State, str, bool]],
    node_label=None,
) -> AutomatonGraph:
    """Build a renderer-agnostic graph.

    ``edges`` are ``(source, target, symbol_label, is_epsilon)`` tuples.
    Parallel transitions between the same pair of states are merged onto one
    edge carrying every symbol, which is how automata are drawn by hand;
    self-loops are flagged so a renderer can route them differently.

    Node order follows the state order of the automaton and edge order follows
    first appearance, so the output is stable across runs.
    """
    final_set = set(final_states)

    nodes = tuple(
        GraphNode(
            id=state,
            label=node_label(state) if node_label else state,
            is_start=state == start_state,
            is_final=state in final_set,
        )
        for state in states
    )

    merged: "dict[Tuple[State, State], _MergedEdge]" = {}
    for source, target, label, epsilon in edges:
        entry = merged.get((source, target))
        if entry is None:
            entry = _MergedEdge(source=source, target=target)
            merged[(source, target)] = entry
        if label not in entry.symbols:
            entry.symbols.append(label)
        if epsilon:
            entry.has_epsilon = True

    graph_edges = tuple(
        GraphEdge(
            id=f"{entry.source}->{entry.target}",
            source=entry.source,
            target=entry.target,
            symbols=tuple(entry.symbols),
            label=", ".join(entry.symbols),
            is_self_loop=entry.source == entry.target,
            has_epsilon=entry.has_epsilon,
        )
        for entry in merged.values()
    )

    return AutomatonGraph(
        kind=kind,
        nodes=nodes,
        edges=graph_edges,
        start_state=start_state,
        final_states=tuple(state for state in states if state in final_set),
    )
