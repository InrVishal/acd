"""Non-deterministic finite automaton, with epsilon transitions.

The transition relation maps a ``(state, symbol)`` pair to a *set* of states;
epsilon transitions live in the same dictionary under the key ``None``, which
keeps the closure computation and the graph export uniform.
"""

from __future__ import annotations

from typing import Dict, Iterable, List, Mapping, Sequence, Set, Tuple

from .core import (
    EPSILON,
    AutomatonGraph,
    AutomatonValidationError,
    NFASymbol,
    State,
    Symbol,
    ValidationResult,
    build_graph,
    is_epsilon,
    symbol_label,
)
from .validation import normalise_targets, validate_nfa


class NFA:
    """A non-deterministic finite automaton (Q, S, delta, q0, F).

    ``transitions`` maps ``(state, symbol)`` to the set of target states;
    ``symbol`` is :data:`~automata.core.EPSILON` (``None``) for an epsilon
    transition. A single target may be written as a bare string.
    """

    def __init__(
        self,
        states: Sequence[State],
        alphabet: Sequence[Symbol],
        start_state: State,
        final_states: Iterable[State],
        transitions: Mapping[Tuple[State, NFASymbol], Iterable[State]],
    ) -> None:
        result = validate_nfa(states, alphabet, start_state, final_states, transitions)
        if not result.valid:
            raise AutomatonValidationError("NFA", result.errors)

        self.states: Tuple[State, ...] = tuple(states)
        self.alphabet: Tuple[Symbol, ...] = tuple(alphabet)
        self.start_state: State = start_state
        self._final_set = set(final_states)
        self.final_states: Tuple[State, ...] = tuple(
            state for state in self.states if state in self._final_set
        )

        # Target lists are kept in state-declaration order so that the tables,
        # the graph and the subset construction are reproducible.
        order = {state: index for index, state in enumerate(self.states)}
        relation: Dict[Tuple[State, NFASymbol], Tuple[State, ...]] = {}
        for key, raw_targets in transitions.items():
            targets = set(relation.get(key, ())) | set(normalise_targets(raw_targets))
            relation[key] = tuple(sorted(targets, key=lambda state: order.get(state, 0)))
        self.transitions = relation

    @staticmethod
    def validate(
        states: Sequence[State],
        alphabet: Sequence[Symbol],
        start_state: State,
        final_states: Iterable[State],
        transitions: Mapping[Tuple[State, NFASymbol], Iterable[State]],
    ) -> ValidationResult:
        """Validate a definition without constructing anything."""
        return validate_nfa(states, alphabet, start_state, final_states, transitions)

    def transitions_from(self, state: State, symbol: NFASymbol) -> Tuple[State, ...]:
        """Every target of delta(state, symbol); empty when there is none."""
        return self.transitions.get((state, symbol), ())

    def epsilon_transitions_from(self, state: State) -> Tuple[State, ...]:
        """Targets of the epsilon transitions leaving ``state``."""
        return self.transitions_from(state, EPSILON)

    def is_state(self, state: State) -> bool:
        return state in self.states

    def is_final_state(self, state: State) -> bool:
        return state in self._final_set

    def contains_final_state(self, states: Iterable[State]) -> bool:
        """True when at least one state of the set is accepting."""
        return any(state in self._final_set for state in states)

    def has_epsilon_transitions(self) -> bool:
        return any(is_epsilon(symbol) for _, symbol in self.transitions)

    def epsilon_closure(self, states: Iterable[State]) -> Set[State]:
        """Every state reachable from ``states`` using epsilon transitions only.

        The given states are part of their own closure. Implemented as the
        textbook stack-driven fixed point, so cycles of epsilon transitions
        terminate instead of recursing forever.
        """
        closure: Set[State] = set()
        stack: List[State] = []
        for state in states:
            if self.is_state(state) and state not in closure:
                closure.add(state)
                stack.append(state)
        while stack:
            current = stack.pop()
            for target in self.epsilon_transitions_from(current):
                if target not in closure:
                    closure.add(target)
                    stack.append(target)
        return closure

    def move(self, states: Iterable[State], symbol: Symbol) -> Set[State]:
        """move(T, a): states reachable by consuming exactly one ``a``.

        No epsilon closure is applied.
        """
        result: Set[State] = set()
        for state in states:
            result.update(self.transitions_from(state, symbol))
        return result

    def step(self, states: Iterable[State], symbol: Symbol) -> Set[State]:
        """One full step of the subset simulation: closure(move(closure(T), a))."""
        return self.epsilon_closure(self.move(self.epsilon_closure(states), symbol))

    def initial_states(self) -> Set[State]:
        """The epsilon closure of the start state."""
        return self.epsilon_closure([self.start_state])

    def order_states(self, states: Iterable[State]) -> List[State]:
        """Sort a set of states into the declaration order of this automaton."""
        wanted = set(states)
        return [state for state in self.states if state in wanted]

    def reachable_states(self) -> List[State]:
        """States reachable from the start state over any symbol, epsilon included."""
        visited = {self.start_state}
        order = [self.start_state]
        queue = [self.start_state]
        columns: List[NFASymbol] = list(self.alphabet) + [EPSILON]
        while queue:
            current = queue.pop(0)
            for symbol in columns:
                for target in self.transitions_from(current, symbol):
                    if target not in visited:
                        visited.add(target)
                        order.append(target)
                        queue.append(target)
        return order

    def unreachable_states(self) -> List[State]:
        """States that no input can ever reach, in declaration order."""
        reachable = set(self.reachable_states())
        return [state for state in self.states if state not in reachable]

    def transition_table(self) -> Dict[State, Dict[str, List[State]]]:
        """The full transition table, including the epsilon column."""
        columns: List[NFASymbol] = list(self.alphabet) + [EPSILON]
        return {
            state: {
                symbol_label(symbol): list(self.transitions_from(state, symbol))
                for symbol in columns
            }
            for state in self.states
        }

    def accepts(self, word: Iterable[Symbol]) -> bool:
        """Run the machine by tracking the set of current states.

        As on :class:`~automata.dfa.DFA`, this exists to verify the algorithms
        (in particular that the subset construction preserves the language).
        """
        current = self.initial_states()
        for symbol in word:
            current = self.epsilon_closure(self.move(current, symbol))
            if not current:
                return False
        return self.contains_final_state(current)

    def to_graph(self, node_label=None) -> AutomatonGraph:
        """Node/edge data for a renderer.

        Every target of a non-deterministic transition becomes its own
        directed edge, and epsilon edges are flagged so they can be drawn
        differently (dashed, for instance).
        """
        columns: List[NFASymbol] = list(self.alphabet) + [EPSILON]
        edges = [
            (state, target, symbol_label(symbol), is_epsilon(symbol))
            for state in self.states
            for symbol in columns
            for target in self.transitions_from(state, symbol)
        ]
        return build_graph(
            kind="NFA",
            states=self.states,
            start_state=self.start_state,
            final_states=self.final_states,
            edges=edges,
            node_label=node_label,
        )

    def to_dict(self) -> dict:
        """The plain 5-tuple this NFA was built from, with targets normalised."""
        columns: List[NFASymbol] = list(self.alphabet) + [EPSILON]
        transitions = [
            {
                "from": state,
                "symbol": symbol_label(symbol),
                "isEpsilon": is_epsilon(symbol),
                "to": list(self.transitions_from(state, symbol)),
            }
            for state in self.states
            for symbol in columns
            if self.transitions_from(state, symbol)
        ]
        return {
            "states": list(self.states),
            "alphabet": list(self.alphabet),
            "startState": self.start_state,
            "finalStates": list(self.final_states),
            "transitions": transitions,
        }

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return (
            f"NFA(states={len(self.states)}, alphabet={list(self.alphabet)}, "
            f"start={self.start_state!r}, final={list(self.final_states)}, "
            f"epsilon={self.has_epsilon_transitions()})"
        )
