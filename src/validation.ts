/**
 * Validation of automaton definitions.
 *
 * Both validators are pure functions over plain definitions: they never throw
 * and they report every problem they find, so a caller can show a complete
 * list of mistakes instead of the first one. The `create` factories on
 * {@link DFA} and {@link NFA} wrap them and throw
 * {@link AutomatonValidationError} when the result is invalid.
 */

import {
  EPSILON_LABEL,
  isEpsilon,
  symbolLabel,
  type DFADefinition,
  type NFADefinition,
  type StateId,
  type ValidationCode,
  type ValidationIssue,
  type ValidationResult,
} from "./types.js";

function issue(code: ValidationCode, message: string): ValidationIssue {
  return { code, message };
}

function isBlank(value: string): boolean {
  return typeof value !== "string" || value.trim().length === 0;
}

/** Normalise the `to` field of an NFA transition to a list of states. */
export function targetsOf(to: StateId | readonly StateId[]): readonly StateId[] {
  return Array.isArray(to) ? to : [to as StateId];
}

/**
 * Checks common to both machine kinds: the state set, the alphabet, the start
 * state and the final states.
 */
function validateCore(
  definition: DFADefinition | NFADefinition,
  errors: ValidationIssue[],
): { states: Set<StateId>; alphabet: Set<string> } {
  const states = new Set<StateId>();
  if (definition.states.length === 0) {
    errors.push(issue("EMPTY_STATE_SET", "an automaton must declare at least one state"));
  }
  for (const state of definition.states) {
    if (isBlank(state)) {
      errors.push(issue("INVALID_STATE_ID", "state identifiers must be non-empty strings"));
      continue;
    }
    if (states.has(state)) {
      errors.push(issue("DUPLICATE_STATE", `state "${state}" is declared more than once`));
      continue;
    }
    states.add(state);
  }

  const alphabet = new Set<string>();
  for (const symbol of definition.alphabet) {
    if (isBlank(symbol)) {
      errors.push(issue("INVALID_SYMBOL", "alphabet symbols must be non-empty strings"));
      continue;
    }
    if (symbol === EPSILON_LABEL) {
      errors.push(
        issue(
          "EPSILON_IN_ALPHABET",
          `"${EPSILON_LABEL}" may not be an alphabet symbol; declare epsilon transitions with the EPSILON value instead`,
        ),
      );
      continue;
    }
    if (alphabet.has(symbol)) {
      errors.push(issue("DUPLICATE_SYMBOL", `symbol "${symbol}" is declared more than once`));
      continue;
    }
    alphabet.add(symbol);
  }

  if (isBlank(definition.startState)) {
    errors.push(issue("MISSING_START_STATE", "a start state is required"));
  } else if (!states.has(definition.startState)) {
    errors.push(
      issue("UNKNOWN_START_STATE", `start state "${definition.startState}" is not a declared state`),
    );
  }

  for (const state of definition.finalStates) {
    if (!states.has(state)) {
      errors.push(issue("UNKNOWN_FINAL_STATE", `final state "${state}" is not a declared state`));
    }
  }

  return { states, alphabet };
}

/**
 * Validate a DFA definition.
 *
 * A partial transition function is accepted: a missing (state, symbol) pair
 * means the machine rejects at that point. What is rejected is a genuine
 * violation of determinism, an epsilon transition, or a reference to an
 * undeclared state or symbol.
 */
export function validateDFA(definition: DFADefinition): ValidationResult {
  const errors: ValidationIssue[] = [];
  const { states, alphabet } = validateCore(definition, errors);

  const seen = new Set<string>();
  for (const transition of definition.transitions) {
    const { from, symbol, to } = transition;
    if (!states.has(from)) {
      errors.push(
        issue("UNKNOWN_TRANSITION_SOURCE", `transition source "${from}" is not a declared state`),
      );
    }
    if (!states.has(to)) {
      errors.push(
        issue("UNKNOWN_TRANSITION_TARGET", `transition target "${to}" is not a declared state`),
      );
    }
    if (symbol === null || symbol === undefined) {
      errors.push(
        issue(
          "EPSILON_TRANSITION_IN_DFA",
          `state "${from}" has an epsilon transition; a DFA may not contain one`,
        ),
      );
      continue;
    }
    if (!alphabet.has(symbol)) {
      errors.push(
        issue(
          "UNKNOWN_TRANSITION_SYMBOL",
          `symbol "${symbol}" on transition from "${from}" is not in the alphabet`,
        ),
      );
      continue;
    }
    const key = JSON.stringify([from, symbol]);
    if (seen.has(key)) {
      errors.push(
        issue(
          "NONDETERMINISTIC_TRANSITION",
          `state "${from}" has more than one transition on "${symbol}"`,
        ),
      );
      continue;
    }
    seen.add(key);
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validate an NFA definition.
 *
 * Several transitions for the same (state, symbol) pair are expected, and so
 * are epsilon transitions; both are what makes the machine non-deterministic.
 */
export function validateNFA(definition: NFADefinition): ValidationResult {
  const errors: ValidationIssue[] = [];
  const { states, alphabet } = validateCore(definition, errors);

  for (const transition of definition.transitions) {
    const { from, symbol } = transition;
    if (!states.has(from)) {
      errors.push(
        issue("UNKNOWN_TRANSITION_SOURCE", `transition source "${from}" is not a declared state`),
      );
    }
    if (!isEpsilon(symbol) && !alphabet.has(symbol)) {
      errors.push(
        issue(
          "UNKNOWN_TRANSITION_SYMBOL",
          `symbol "${symbolLabel(symbol)}" on transition from "${from}" is not in the alphabet`,
        ),
      );
    }
    const targets = targetsOf(transition.to);
    if (targets.length === 0) {
      errors.push(
        issue(
          "EMPTY_TRANSITION_TARGET",
          `transition from "${from}" on "${symbolLabel(symbol)}" has no target state`,
        ),
      );
    }
    for (const target of targets) {
      if (!states.has(target)) {
        errors.push(
          issue(
            "UNKNOWN_TRANSITION_TARGET",
            `transition target "${target}" is not a declared state`,
          ),
        );
      }
    }
  }

  return { valid: errors.length === 0, errors };
}
