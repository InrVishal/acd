"""Validation of DFA and NFA definitions.

Both validators are pure functions: they never raise and they report *every*
problem they find, so a caller can show a complete list of mistakes instead of
only the first one. :class:`~automata.dfa.DFA` and :class:`~automata.nfa.NFA`
call them from their constructors and raise
:class:`~automata.core.AutomatonValidationError` when the result is invalid.
"""

from __future__ import annotations

from typing import Iterable, List, Mapping, Sequence, Set, Tuple

from .core import (
    EPSILON_LABEL,
    NFASymbol,
    State,
    Symbol,
    ValidationIssue,
    ValidationResult,
    is_epsilon,
    symbol_label,
)


def normalise_targets(targets) -> Tuple[State, ...]:
    """Normalise the right-hand side of an NFA transition to a tuple of states.

    A single state may be written as a bare string; several states as any
    iterable (set, list, tuple, frozenset).
    """
    if isinstance(targets, str):
        return (targets,)
    if targets is None:
        return ()
    return tuple(targets)


def _is_blank(value) -> bool:
    return not isinstance(value, str) or value.strip() == ""


def _validate_core(
    states: Sequence[State],
    alphabet: Sequence[Symbol],
    start_state: State,
    final_states: Iterable[State],
    errors: List[ValidationIssue],
) -> Tuple[Set[State], Set[Symbol]]:
    """Checks common to both machine kinds."""
    seen_states: Set[State] = set()
    if len(list(states)) == 0:
        errors.append(
            ValidationIssue("EMPTY_STATE_SET", "an automaton must declare at least one state")
        )
    for state in states:
        if _is_blank(state):
            errors.append(
                ValidationIssue("INVALID_STATE_ID", "state identifiers must be non-empty strings")
            )
            continue
        if state in seen_states:
            errors.append(
                ValidationIssue("DUPLICATE_STATE", f'state "{state}" is declared more than once')
            )
            continue
        seen_states.add(state)

    seen_symbols: Set[Symbol] = set()
    for symbol in alphabet:
        if _is_blank(symbol):
            errors.append(
                ValidationIssue("INVALID_SYMBOL", "alphabet symbols must be non-empty strings")
            )
            continue
        if symbol == EPSILON_LABEL:
            errors.append(
                ValidationIssue(
                    "EPSILON_IN_ALPHABET",
                    f'"{EPSILON_LABEL}" may not be an alphabet symbol; '
                    "declare epsilon transitions with the EPSILON value instead",
                )
            )
            continue
        if symbol in seen_symbols:
            errors.append(
                ValidationIssue("DUPLICATE_SYMBOL", f'symbol "{symbol}" is declared more than once')
            )
            continue
        seen_symbols.add(symbol)

    if _is_blank(start_state):
        errors.append(ValidationIssue("MISSING_START_STATE", "a start state is required"))
    elif start_state not in seen_states:
        errors.append(
            ValidationIssue(
                "UNKNOWN_START_STATE", f'start state "{start_state}" is not a declared state'
            )
        )

    for state in final_states:
        if state not in seen_states:
            errors.append(
                ValidationIssue(
                    "UNKNOWN_FINAL_STATE", f'final state "{state}" is not a declared state'
                )
            )

    return seen_states, seen_symbols


def validate_dfa(
    states: Sequence[State],
    alphabet: Sequence[Symbol],
    start_state: State,
    final_states: Iterable[State],
    transitions: Mapping[Tuple[State, Symbol], State],
) -> ValidationResult:
    """Validate a DFA definition.

    A partial transition function is accepted: a missing ``(state, symbol)``
    entry means the machine rejects at that point. What is rejected is a
    genuine violation of determinism (a set of targets or an epsilon
    transition) or a reference to an undeclared state or symbol.
    """
    errors: List[ValidationIssue] = []
    known_states, known_symbols = _validate_core(
        states, alphabet, start_state, final_states, errors
    )

    for key, target in transitions.items():
        source, symbol = key
        if source not in known_states:
            errors.append(
                ValidationIssue(
                    "UNKNOWN_TRANSITION_SOURCE",
                    f'transition source "{source}" is not a declared state',
                )
            )
        if is_epsilon(symbol):
            errors.append(
                ValidationIssue(
                    "EPSILON_TRANSITION_IN_DFA",
                    f'state "{source}" has an epsilon transition; a DFA may not contain one',
                )
            )
            continue
        if not isinstance(target, str):
            errors.append(
                ValidationIssue(
                    "NONDETERMINISTIC_TRANSITION",
                    f'state "{source}" maps "{symbol}" to several states; '
                    "a DFA transition has exactly one target",
                )
            )
            continue
        if target not in known_states:
            errors.append(
                ValidationIssue(
                    "UNKNOWN_TRANSITION_TARGET",
                    f'transition target "{target}" is not a declared state',
                )
            )
        if symbol not in known_symbols:
            errors.append(
                ValidationIssue(
                    "UNKNOWN_TRANSITION_SYMBOL",
                    f'symbol "{symbol}" on transition from "{source}" is not in the alphabet',
                )
            )

    return ValidationResult(valid=not errors, errors=tuple(errors))


def validate_nfa(
    states: Sequence[State],
    alphabet: Sequence[Symbol],
    start_state: State,
    final_states: Iterable[State],
    transitions: Mapping[Tuple[State, NFASymbol], Iterable[State]],
) -> ValidationResult:
    """Validate an NFA definition.

    Several targets for the same ``(state, symbol)`` pair are expected, and so
    are epsilon transitions; both are what makes the machine non-deterministic.
    An empty target set is allowed and simply means "no move".
    """
    errors: List[ValidationIssue] = []
    known_states, known_symbols = _validate_core(
        states, alphabet, start_state, final_states, errors
    )

    for key, raw_targets in transitions.items():
        source, symbol = key
        if source not in known_states:
            errors.append(
                ValidationIssue(
                    "UNKNOWN_TRANSITION_SOURCE",
                    f'transition source "{source}" is not a declared state',
                )
            )
        if not is_epsilon(symbol) and symbol not in known_symbols:
            errors.append(
                ValidationIssue(
                    "UNKNOWN_TRANSITION_SYMBOL",
                    f'symbol "{symbol_label(symbol)}" on transition from "{source}" '
                    "is not in the alphabet",
                )
            )
        for target in normalise_targets(raw_targets):
            if target not in known_states:
                errors.append(
                    ValidationIssue(
                        "UNKNOWN_TRANSITION_TARGET",
                        f'transition target "{target}" is not a declared state',
                    )
                )

    return ValidationResult(valid=not errors, errors=tuple(errors))
