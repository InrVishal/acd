/**
 * Public API of the automata package.
 *
 * Three independent pieces sit behind it: the DFA model, the NFA model
 * (with epsilon transitions) and the subset construction that turns the
 * second into the first. Each of them can produce the node/edge graph data a
 * visualisation needs, without depending on any renderer.
 */

export {
  AutomatonValidationError,
  EPSILON,
  EPSILON_LABEL,
  isEpsilon,
  symbolLabel,
  type DFADefinition,
  type DFATransition,
  type EpsilonSymbol,
  type InputSymbol,
  type NFADefinition,
  type NFAInput,
  type NFATransition,
  type StateId,
  type ValidationCode,
  type ValidationIssue,
  type ValidationResult,
} from "./types.js";

export {
  buildGraph,
  type AutomatonGraph,
  type BuildGraphParams,
  type GraphEdge,
  type GraphNode,
  type RawEdge,
} from "./graph.js";

export { validateDFA, validateNFA, targetsOf } from "./validation.js";

export { DFA, DEFAULT_TRAP_STATE, type DFATransitionTable } from "./dfa.js";

export { NFA, type NFATransitionTable } from "./nfa.js";

export {
  conversionGraph,
  convertNFAToDFA,
  formatStateSet,
  DEAD_STATE_LABEL,
  type ConversionResult,
  type SubsetConstructionOptions,
  type SubsetMove,
  type SubsetStep,
} from "./subset-construction.js";
