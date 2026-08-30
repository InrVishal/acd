/**
 * Core data types shared by every automaton in this package.
 *
 * The model is intentionally plain data: definitions are JSON-serialisable
 * objects, so they can be produced by a parser, stored in a fixture file or
 * handed to a renderer without any conversion step.
 */

/** Identifier of a single state, e.g. `"q0"`. */
export type StateId = string;

/** A single symbol of an input alphabet, e.g. `"a"`. */
export type InputSymbol = string;

/**
 * The empty string transition of an NFA.
 *
 * ε is modelled as `null` rather than as a reserved character so that no
 * printable symbol is stolen from the alphabet; `"ε"` is used for display
 * only (see {@link EPSILON_LABEL}).
 */
export type EpsilonSymbol = null;

/** The ε value used in transition definitions. */
export const EPSILON: EpsilonSymbol = null;

/** Human readable rendering of ε, used in labels and transition tables. */
export const EPSILON_LABEL = "ε";

/** Anything that may label an NFA transition: a real symbol or ε. */
export type NFAInput = InputSymbol | EpsilonSymbol;

/** Type guard: is this transition label the empty string? */
export function isEpsilon(symbol: NFAInput): symbol is EpsilonSymbol {
  return symbol === EPSILON;
}

/** Display label for a transition symbol (`"ε"` for the empty string). */
export function symbolLabel(symbol: NFAInput): string {
  return isEpsilon(symbol) ? EPSILON_LABEL : symbol;
}

/** One edge of a DFA transition function: δ(from, symbol) = to. */
export interface DFATransition {
  readonly from: StateId;
  readonly symbol: InputSymbol;
  readonly to: StateId;
}

/**
 * One edge of an NFA transition relation: δ(from, symbol) ∋ to.
 *
 * `to` accepts a single state or a list of states so that the several
 * targets of one (state, symbol) pair can be written on one line.
 * `symbol` is {@link EPSILON} for an ε-transition.
 */
export interface NFATransition {
  readonly from: StateId;
  readonly symbol: NFAInput;
  readonly to: StateId | readonly StateId[];
}

/** Complete 5-tuple definition of a deterministic finite automaton. */
export interface DFADefinition {
  readonly states: readonly StateId[];
  readonly alphabet: readonly InputSymbol[];
  readonly startState: StateId;
  readonly finalStates: readonly StateId[];
  readonly transitions: readonly DFATransition[];
}

/** Complete 5-tuple definition of a non-deterministic finite automaton. */
export interface NFADefinition {
  readonly states: readonly StateId[];
  readonly alphabet: readonly InputSymbol[];
  readonly startState: StateId;
  readonly finalStates: readonly StateId[];
  readonly transitions: readonly NFATransition[];
}

/** Machine readable reason why a definition was rejected. */
export type ValidationCode =
  | "EMPTY_STATE_SET"
  | "INVALID_STATE_ID"
  | "DUPLICATE_STATE"
  | "INVALID_SYMBOL"
  | "DUPLICATE_SYMBOL"
  | "EPSILON_IN_ALPHABET"
  | "MISSING_START_STATE"
  | "UNKNOWN_START_STATE"
  | "UNKNOWN_FINAL_STATE"
  | "UNKNOWN_TRANSITION_SOURCE"
  | "UNKNOWN_TRANSITION_TARGET"
  | "UNKNOWN_TRANSITION_SYMBOL"
  | "EPSILON_TRANSITION_IN_DFA"
  | "NONDETERMINISTIC_TRANSITION"
  | "EMPTY_TRANSITION_TARGET";

/** A single validation failure. */
export interface ValidationIssue {
  readonly code: ValidationCode;
  readonly message: string;
}

/** Outcome of validating a definition. */
export interface ValidationResult {
  readonly valid: boolean;
  readonly errors: readonly ValidationIssue[];
}

/** Error thrown by the `create` factories when a definition is invalid. */
export class AutomatonValidationError extends Error {
  readonly errors: readonly ValidationIssue[];

  constructor(kind: "DFA" | "NFA", errors: readonly ValidationIssue[]) {
    const detail = errors.map((issue) => `- ${issue.code}: ${issue.message}`).join("\n");
    super(`Invalid ${kind} definition:\n${detail}`);
    this.name = "AutomatonValidationError";
    this.errors = errors;
  }
}
