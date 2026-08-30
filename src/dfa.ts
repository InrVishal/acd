/**
 * Deterministic finite automaton.
 *
 * The transition function is stored as a nested map, so lookups are O(1) and
 * the class can answer the questions a visualiser asks: the transition table,
 * the reachable part of the machine, and a node/edge graph.
 */

import { buildGraph, type AutomatonGraph, type RawEdge } from "./graph.js";
import {
  AutomatonValidationError,
  type DFADefinition,
  type DFATransition,
  type InputSymbol,
  type StateId,
  type ValidationResult,
} from "./types.js";
import { validateDFA } from "./validation.js";

/**
 * Transition table of a DFA: `table[state][symbol]` is the target state, or
 * `null` where the (partial) transition function is undefined.
 */
export type DFATransitionTable = Record<StateId, Record<InputSymbol, StateId | null>>;

/** Default identifier of the trap state added by {@link DFA.complete}. */
export const DEFAULT_TRAP_STATE = "TRAP";

export class DFA {
  readonly states: readonly StateId[];
  readonly alphabet: readonly InputSymbol[];
  readonly startState: StateId;
  readonly finalStates: readonly StateId[];
  readonly transitions: readonly DFATransition[];

  private readonly finalSet: ReadonlySet<StateId>;
  private readonly delta: ReadonlyMap<StateId, ReadonlyMap<InputSymbol, StateId>>;

  private constructor(definition: DFADefinition) {
    this.states = [...definition.states];
    this.alphabet = [...definition.alphabet];
    this.startState = definition.startState;
    this.finalSet = new Set(definition.finalStates);
    this.finalStates = this.states.filter((state) => this.finalSet.has(state));

    const delta = new Map<StateId, Map<InputSymbol, StateId>>();
    for (const state of this.states) {
      delta.set(state, new Map<InputSymbol, StateId>());
    }
    const transitions: DFATransition[] = [];
    for (const transition of definition.transitions) {
      delta.get(transition.from)?.set(transition.symbol, transition.to);
      transitions.push({ from: transition.from, symbol: transition.symbol, to: transition.to });
    }
    this.delta = delta;
    this.transitions = transitions;
  }

  /** Validate a definition without constructing anything. */
  static validate(definition: DFADefinition): ValidationResult {
    return validateDFA(definition);
  }

  /**
   * Build a DFA from a definition.
   *
   * @throws {AutomatonValidationError} if the definition is invalid.
   */
  static create(definition: DFADefinition): DFA {
    const result = validateDFA(definition);
    if (!result.valid) {
      throw new AutomatonValidationError("DFA", result.errors);
    }
    return new DFA(definition);
  }

  /** The single target of delta(state, symbol), or `undefined` if undefined. */
  transition(state: StateId, symbol: InputSymbol): StateId | undefined {
    return this.delta.get(state)?.get(symbol);
  }

  /** Every transition leaving `state`, in alphabet order. */
  transitionsFrom(state: StateId): readonly DFATransition[] {
    const row = this.delta.get(state);
    if (row === undefined) {
      return [];
    }
    const result: DFATransition[] = [];
    for (const symbol of this.alphabet) {
      const target = row.get(symbol);
      if (target !== undefined) {
        result.push({ from: state, symbol, to: target });
      }
    }
    return result;
  }

  isState(state: StateId): boolean {
    return this.delta.has(state);
  }

  isFinalState(state: StateId): boolean {
    return this.finalSet.has(state);
  }

  /** True when delta is total, i.e. every state has a transition per symbol. */
  isComplete(): boolean {
    return this.states.every((state) =>
      this.alphabet.every((symbol) => this.transition(state, symbol) !== undefined),
    );
  }

  /** The full transition table, with `null` for undefined entries. */
  transitionTable(): DFATransitionTable {
    const table: DFATransitionTable = {};
    for (const state of this.states) {
      const row: Record<InputSymbol, StateId | null> = {};
      for (const symbol of this.alphabet) {
        row[symbol] = this.transition(state, symbol) ?? null;
      }
      table[state] = row;
    }
    return table;
  }

  /** States reachable from the start state, in breadth-first order. */
  reachableStates(): readonly StateId[] {
    const visited = new Set<StateId>([this.startState]);
    const order: StateId[] = [this.startState];
    const queue: StateId[] = [this.startState];
    while (queue.length > 0) {
      const current = queue.shift() as StateId;
      for (const symbol of this.alphabet) {
        const next = this.transition(current, symbol);
        if (next !== undefined && !visited.has(next)) {
          visited.add(next);
          order.push(next);
          queue.push(next);
        }
      }
    }
    return order;
  }

  /** States that no input can ever reach, in declaration order. */
  unreachableStates(): readonly StateId[] {
    const reachable = new Set(this.reachableStates());
    return this.states.filter((state) => !reachable.has(state));
  }

  /** A copy of this DFA with the unreachable states (and their edges) removed. */
  removeUnreachableStates(): DFA {
    const reachable = new Set(this.reachableStates());
    return new DFA({
      states: this.states.filter((state) => reachable.has(state)),
      alphabet: this.alphabet,
      startState: this.startState,
      finalStates: this.finalStates.filter((state) => reachable.has(state)),
      transitions: this.transitions.filter(
        (transition) => reachable.has(transition.from) && reachable.has(transition.to),
      ),
    });
  }

  /**
   * A copy whose transition function is total: every missing entry is routed
   * to a non-accepting trap state, which is added only if it is needed.
   */
  complete(trapState: StateId = DEFAULT_TRAP_STATE): DFA {
    if (this.isComplete()) {
      return this;
    }
    let trap = trapState;
    while (this.isState(trap)) {
      trap = `${trap}_`;
    }
    const transitions: DFATransition[] = [...this.transitions];
    for (const state of this.states) {
      for (const symbol of this.alphabet) {
        if (this.transition(state, symbol) === undefined) {
          transitions.push({ from: state, symbol, to: trap });
        }
      }
    }
    for (const symbol of this.alphabet) {
      transitions.push({ from: trap, symbol, to: trap });
    }
    return new DFA({
      states: [...this.states, trap],
      alphabet: this.alphabet,
      startState: this.startState,
      finalStates: this.finalStates,
      transitions,
    });
  }

  /**
   * Run the machine over an input word.
   *
   * Simulation is not a product feature here; it exists so the algorithms can
   * be verified against each other (an NFA and the DFA built from it must
   * accept exactly the same language).
   */
  accepts(input: readonly InputSymbol[]): boolean {
    let current: StateId | undefined = this.startState;
    for (const symbol of input) {
      current = this.transition(current, symbol);
      if (current === undefined) {
        return false;
      }
    }
    return this.isFinalState(current);
  }

  /** Node/edge data for a renderer. Parallel symbols share one edge. */
  toGraph(nodeLabel?: (id: StateId) => string): AutomatonGraph {
    const edges: RawEdge[] = [];
    for (const state of this.states) {
      for (const transition of this.transitionsFrom(state)) {
        edges.push({
          from: transition.from,
          to: transition.to,
          symbol: transition.symbol,
          isEpsilon: false,
        });
      }
    }
    return buildGraph({
      type: "DFA",
      states: this.states,
      startState: this.startState,
      finalStates: this.finalStates,
      edges,
      ...(nodeLabel ? { nodeLabel } : {}),
    });
  }

  /** The plain definition this DFA was built from. */
  toDefinition(): DFADefinition {
    return {
      states: [...this.states],
      alphabet: [...this.alphabet],
      startState: this.startState,
      finalStates: [...this.finalStates],
      transitions: this.transitions.map((transition) => ({ ...transition })),
    };
  }

  toJSON(): DFADefinition {
    return this.toDefinition();
  }
}
