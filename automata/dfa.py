"""Deterministic finite automaton.

The transition function is stored as a dictionary keyed by ``(state, symbol)``,
so lookups are O(1) and the class can answer the questions a visualisation
asks: the transition table, the reachable part of the machine, and a node/edge
graph.
"""

from __future__ import annotations

from typing import Dict, Iterable, List, Mapping, Optional, Sequence, Tuple

from .core import (
    AutomatonGraph,
    AutomatonValidationError,
    State,
    Symbol,
    ValidationResult,
    build_graph,
)
from .validation import validate_dfa

#: Default identifier of the trap state added by :meth:`DFA.complete`.
DEFAULT_TRAP_STATE = "TRAP"


class DFA:
    """A deterministic finite automaton (Q, S, delta, q0, F).

    ``transitions`` maps ``(state, symbol)`` to a single target state. The
    transition function may be partial; :meth:`is_complete` and
    :meth:`complete` make the difference explicit.
    """

    def __init__(
        self,
        states: Sequence[State],
        alphabet: Sequence[Symbol],
        start_state: State,
        final_states: Iterable[State],
        transitions: Mapping[Tuple[State, Symbol], State],
    ) -> None:
        result = validate_dfa(states, alphabet, start_state, final_states, transitions)
        if not result.valid:
            raise AutomatonValidationError("DFA", result.errors)

        self.states: Tuple[State, ...] = tuple(states)
        self.alphabet: Tuple[Symbol, ...] = tuple(alphabet)
        self.start_state: State = start_state
        self._final_set = set(final_states)
        self.final_states: Tuple[State, ...] = tuple(
            state for state in self.states if state in self._final_set
        )
        self.transitions: Dict[Tuple[State, Symbol], State] = dict(transitions)

    @staticmethod
    def validate(
        states: Sequence[State],
        alphabet: Sequence[Symbol],
        start_state: State,
        final_states: Iterable[State],
        transitions: Mapping[Tuple[State, Symbol], State],
    ) -> ValidationResult:
        """Validate a definition without constructing anything."""
        return validate_dfa(states, alphabet, start_state, final_states, transitions)

    def transition(self, state: State, symbol: Symbol) -> Optional[State]:
        """delta(state, symbol), or ``None`` where the function is undefined."""
        return self.transitions.get((state, symbol))

    def transitions_from(self, state: State) -> List[Tuple[Symbol, State]]:
        """``(symbol, target)`` pairs leaving ``state``, in alphabet order."""
        pairs = []
        for symbol in self.alphabet:
            target = self.transition(state, symbol)
            if target is not None:
                pairs.append((symbol, target))
        return pairs

    def is_state(self, state: State) -> bool:
        return state in self.states

    def is_final_state(self, state: State) -> bool:
        return state in self._final_set

    def is_complete(self) -> bool:
        """True when delta is total: every state has a target for every symbol."""
        return all(
            self.transition(state, symbol) is not None
            for state in self.states
            for symbol in self.alphabet
        )

    def transition_table(self) -> Dict[State, Dict[Symbol, Optional[State]]]:
        """The full transition table, with ``None`` for undefined entries."""
        return {
            state: {symbol: self.transition(state, symbol) for symbol in self.alphabet}
            for state in self.states
        }

    def reachable_states(self) -> List[State]:
        """States reachable from the start state, in breadth-first order."""
        visited = {self.start_state}
        order = [self.start_state]
        queue = [self.start_state]
        while queue:
            current = queue.pop(0)
            for symbol in self.alphabet:
                target = self.transition(current, symbol)
                if target is not None and target not in visited:
                    visited.add(target)
                    order.append(target)
                    queue.append(target)
        return order

    def unreachable_states(self) -> List[State]:
        """States that no input can ever reach, in declaration order."""
        reachable = set(self.reachable_states())
        return [state for state in self.states if state not in reachable]

    def remove_unreachable_states(self) -> "DFA":
        """A copy without the unreachable states and their transitions."""
        reachable = set(self.reachable_states())
        return DFA(
            states=[state for state in self.states if state in reachable],
            alphabet=self.alphabet,
            start_state=self.start_state,
            final_states=[state for state in self.final_states if state in reachable],
            transitions={
                (source, symbol): target
                for (source, symbol), target in self.transitions.items()
                if source in reachable and target in reachable
            },
        )

    def complete(self, trap_state: State = DEFAULT_TRAP_STATE) -> "DFA":
        """A copy whose transition function is total.

        Every missing entry is routed to a non-accepting trap state, which is
        added only if it is actually needed.
        """
        if self.is_complete():
            return self
        trap = trap_state
        while self.is_state(trap):
            trap += "_"

        transitions = dict(self.transitions)
        for state in self.states:
            for symbol in self.alphabet:
                if self.transition(state, symbol) is None:
                    transitions[(state, symbol)] = trap
        for symbol in self.alphabet:
            transitions[(trap, symbol)] = trap

        return DFA(
            states=list(self.states) + [trap],
            alphabet=self.alphabet,
            start_state=self.start_state,
            final_states=self.final_states,
            transitions=transitions,
        )

    def accepts(self, word: Iterable[Symbol]) -> bool:
        """Run the machine over an input word.

        Simulation is not a product feature here; it exists so the algorithms
        can be verified against each other (an NFA and the DFA built from it
        must accept exactly the same language).
        """
        current: State = self.start_state
        for symbol in word:
            target = self.transition(current, symbol)
            if target is None:
                return False
            current = target
        return self.is_final_state(current)

    def to_graph(self, node_label=None) -> AutomatonGraph:
        """Node/edge data for a renderer. Parallel symbols share one edge."""
        edges = [
            (state, target, symbol, False)
            for state in self.states
            for symbol, target in self.transitions_from(state)
        ]
        return build_graph(
            kind="DFA",
            states=self.states,
            start_state=self.start_state,
            final_states=self.final_states,
            edges=edges,
            node_label=node_label,
        )

    def to_dict(self) -> dict:
        """The plain 5-tuple this DFA was built from."""
        return {
            "states": list(self.states),
            "alphabet": list(self.alphabet),
            "startState": self.start_state,
            "finalStates": list(self.final_states),
            "transitions": [
                {"from": source, "symbol": symbol, "to": target}
                for (source, symbol), target in self.transitions.items()
            ],
        }

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return (
            f"DFA(states={len(self.states)}, alphabet={list(self.alphabet)}, "
            f"start={self.start_state!r}, final={list(self.final_states)})"
        )
