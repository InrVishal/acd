"""NFA to DFA conversion by subset construction.

Every state of the resulting DFA is a set of NFA states, discovered in
breadth-first order starting from the epsilon closure of the NFA start state.
Because the worklist only ever enqueues sets that were actually produced by a
transition, no unreachable DFA state can be generated.

The conversion keeps a full trace: for each subset, and for each symbol, the
intermediate ``move`` set, its epsilon closure, the resulting subset and
whether that subset was new. That is exactly the information a step-by-step
visualisation of the algorithm needs.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List, Optional, Sequence, Tuple

from .core import AutomatonGraph, State, Symbol
from .dfa import DFA
from .nfa import NFA

#: Identifier used for the empty subset (the dead / trap state).
DEAD_STATE_LABEL = "∅"


def format_state_set(states: Sequence[State], empty_label: str = DEAD_STATE_LABEL) -> State:
    """Render a subset of NFA states as a DFA state identifier, e.g. ``{q0,q1}``."""
    if not states:
        return empty_label
    return "{" + ",".join(states) + "}"


@dataclass(frozen=True)
class SubsetMove:
    """What happened for one symbol while processing one subset."""

    symbol: Symbol
    #: move(T, a): targets reached by consuming the symbol, before closure.
    move_result: Tuple[State, ...]
    #: epsilon-closure(move(T, a)): the resulting subset of NFA states.
    closure: Tuple[State, ...]
    #: Identifier of the DFA state for ``closure``, or ``None`` if it was dropped.
    target: Optional[State]
    #: True when this move discovered a subset that had not been seen before.
    discovered_new_state: bool


@dataclass(frozen=True)
class SubsetStep:
    """One iteration of the algorithm: one subset taken off the worklist."""

    order: int
    #: Identifier of the DFA state, e.g. ``{q0,q1}``.
    dfa_state: State
    #: The NFA states it stands for, in NFA declaration order.
    nfa_states: Tuple[State, ...]
    is_start: bool
    is_final: bool
    #: One entry per alphabet symbol, in alphabet order.
    moves: Tuple[SubsetMove, ...] = field(default_factory=tuple)


@dataclass(frozen=True)
class ConversionResult:
    """Everything the conversion produced, including its own trace."""

    #: The converted, validated DFA.
    dfa: DFA
    #: DFA state identifier -> the NFA states it represents.
    state_map: Dict[State, Tuple[State, ...]]
    #: The subsets in discovery order; ``steps[i]`` explains ``dfa.states[i]``.
    steps: Tuple[SubsetStep, ...]
    #: epsilon-closure of the NFA start state, i.e. the first subset.
    initial_closure: Tuple[State, ...]
    #: The alphabet the DFA was built over (the NFA alphabet, without epsilon).
    alphabet: Tuple[Symbol, ...]
    #: Identifier of the trap state if one was materialised, else ``None``.
    dead_state: Optional[State]
    #: NFA states no input can reach; they cannot appear in any subset.
    unreachable_nfa_states: Tuple[State, ...]

    def graph(self) -> AutomatonGraph:
        """Graph data for the converted DFA."""
        return self.dfa.to_graph()

    def trace_rows(self) -> List[Dict[str, str]]:
        """The trace flattened into rows, ready to be printed as a table."""
        rows: List[Dict[str, str]] = []
        for step in self.steps:
            for move in step.moves:
                rows.append(
                    {
                        "step": str(step.order),
                        "subset": step.dfa_state,
                        "symbol": move.symbol,
                        "move": format_state_set(move.move_result),
                        "closure": format_state_set(move.closure),
                        "target": move.target if move.target is not None else DEAD_STATE_LABEL,
                        "new": "yes" if move.discovered_new_state else "",
                    }
                )
        return rows


def convert_nfa_to_dfa(
    nfa: NFA,
    include_dead_state: bool = False,
    dead_state_label: str = DEAD_STATE_LABEL,
) -> ConversionResult:
    """Convert an NFA into an equivalent DFA by subset construction.

    The two machines accept exactly the same language; the DFA states are the
    subsets of NFA states that are actually reachable.

    :param include_dead_state: include the empty subset as an explicit,
        non-accepting trap state, making the transition function total.
        Defaults to ``False``, which yields the smaller partial DFA containing
        only useful states.
    """
    alphabet = tuple(nfa.alphabet)
    initial_closure = tuple(nfa.order_states(nfa.initial_states()))
    start_id = format_state_set(initial_closure, dead_state_label)

    state_map: Dict[State, Tuple[State, ...]] = {}
    dfa_states: List[State] = []
    final_states: List[State] = []
    transitions: Dict[Tuple[State, Symbol], State] = {}
    steps: List[SubsetStep] = []
    queue: List[State] = []
    dead_state: Optional[State] = None

    def register(subset: Tuple[State, ...]) -> Tuple[State, bool]:
        """Give a subset its DFA identifier, enqueueing it the first time."""
        nonlocal dead_state
        identifier = format_state_set(subset, dead_state_label)
        if identifier in state_map:
            return identifier, False
        state_map[identifier] = subset
        dfa_states.append(identifier)
        if nfa.contains_final_state(subset):
            final_states.append(identifier)
        if not subset:
            dead_state = identifier
        queue.append(identifier)
        return identifier, True

    register(initial_closure)

    order = 0
    while queue:
        dfa_state = queue.pop(0)
        subset = state_map[dfa_state]
        moves: List[SubsetMove] = []

        for symbol in alphabet:
            move_result = tuple(nfa.order_states(nfa.move(subset, symbol)))
            closure = tuple(nfa.order_states(nfa.epsilon_closure(move_result)))

            if not closure and not include_dead_state:
                # The empty subset is a trap state: reaching it means the input
                # can never be accepted. Leaving it out keeps the DFA partial
                # but small; pass include_dead_state=True to materialise it.
                moves.append(
                    SubsetMove(
                        symbol=symbol,
                        move_result=move_result,
                        closure=closure,
                        target=None,
                        discovered_new_state=False,
                    )
                )
                continue

            identifier, is_new = register(closure)
            transitions[(dfa_state, symbol)] = identifier
            moves.append(
                SubsetMove(
                    symbol=symbol,
                    move_result=move_result,
                    closure=closure,
                    target=identifier,
                    discovered_new_state=is_new,
                )
            )

        steps.append(
            SubsetStep(
                order=order,
                dfa_state=dfa_state,
                nfa_states=subset,
                is_start=dfa_state == start_id,
                is_final=nfa.contains_final_state(subset),
                moves=tuple(moves),
            )
        )
        order += 1

    dfa = DFA(
        states=dfa_states,
        alphabet=alphabet,
        start_state=start_id,
        final_states=final_states,
        transitions=transitions,
    )

    return ConversionResult(
        dfa=dfa,
        state_map=state_map,
        steps=tuple(steps),
        initial_closure=initial_closure,
        alphabet=alphabet,
        dead_state=dead_state,
        unreachable_nfa_states=tuple(nfa.unreachable_states()),
    )
