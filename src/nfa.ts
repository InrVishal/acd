/**
 * Non-deterministic finite automaton, with epsilon transitions.
 *
 * The transition relation maps a (state, symbol) pair to a *set* of states;
 * epsilon transitions are stored in the same structure under the epsilon key,
 * which keeps the closure computation and the graph export uniform.
 */

import { buildGraph, type AutomatonGraph, type RawEdge } from "./graph.js";
import {
  AutomatonValidationError,
  EPSILON,
  EPSILON_LABEL,
  isEpsilon,
  symbolLabel,
  type InputSymbol,
  type NFADefinition,
  type NFAInput,
  type NFATransition,
  type StateId,
  type ValidationResult,
} from "./types.js";
import { targetsOf, validateNFA } from "./validation.js";

/**
 * Transition table of an NFA: `table[state][symbol]` lists every target of
 * that (state, symbol) pair. The epsilon column is keyed by the epsilon label.
 */
export type NFATransitionTable = Record<StateId, Record<string, readonly StateId[]>>;

/** Internal key for the epsilon column of the transition map. */
const EPSILON_KEY = "epsilon:";

function keyOf(symbol: NFAInput): string {
  return isEpsilon(symbol) ? EPSILON_KEY : `s:${symbol}`;
}

export class NFA {
  readonly states: readonly StateId[];
  readonly alphabet: readonly InputSymbol[];
  readonly startState: StateId;
  readonly finalStates: readonly StateId[];
  readonly transitions: readonly NFATransition[];

  private readonly finalSet: ReadonlySet<StateId>;
  private readonly delta: ReadonlyMap<StateId, ReadonlyMap<string, readonly StateId[]>>;

  private constructor(definition: NFADefinition) {
    this.states = [...definition.states];
    this.alphabet = [...definition.alphabet];
    this.startState = definition.startState;
    this.finalSet = new Set(definition.finalStates);
    this.finalStates = this.states.filter((state) => this.finalSet.has(state));

    const order = new Map<StateId, number>(this.states.map((state, index) => [state, index]));
    const delta = new Map<StateId, Map<string, StateId[]>>();
    for (const state of this.states) {
      delta.set(state, new Map<string, StateId[]>());
    }

    const transitions: NFATransition[] = [];
    for (const transition of definition.transitions) {
      const targets = targetsOf(transition.to);
      transitions.push({
        from: transition.from,
        symbol: transition.symbol,
        to: [...targets],
      });
      const row = delta.get(transition.from);
      if (row === undefined) {
        continue;
      }
      const key = keyOf(transition.symbol);
      let bucket = row.get(key);
      if (bucket === undefined) {
        bucket = [];
        row.set(key, bucket);
      }
      for (const target of targets) {
        if (!bucket.includes(target)) {
          bucket.push(target);
        }
      }
    }

    // Keep every target list in state-declaration order so that the tables,
    // the graph and the subset construction are reproducible.
    for (const row of delta.values()) {
      for (const bucket of row.values()) {
        bucket.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
      }
    }

    this.delta = delta;
    this.transitions = transitions;
  }

  /** Validate a definition without constructing anything. */
  static validate(definition: NFADefinition): ValidationResult {
    return validateNFA(definition);
  }

  /**
   * Build an NFA from a definition.
   *
   * @throws {AutomatonValidationError} if the definition is invalid.
   */
  static create(definition: NFADefinition): NFA {
    const result = validateNFA(definition);
    if (!result.valid) {
      throw new AutomatonValidationError("NFA", result.errors);
    }
    return new NFA(definition);
  }

  /** Every target of delta(state, symbol); empty when there is none. */
  transitionsFrom(state: StateId, symbol: NFAInput): readonly StateId[] {
    return this.delta.get(state)?.get(keyOf(symbol)) ?? [];
  }

  /** Targets of the epsilon transitions leaving `state`. */
  epsilonTransitionsFrom(state: StateId): readonly StateId[] {
    return this.transitionsFrom(state, EPSILON);
  }

  isState(state: StateId): boolean {
    return this.delta.has(state);
  }

  isFinalState(state: StateId): boolean {
    return this.finalSet.has(state);
  }

  /** True when at least one state in the set is accepting. */
  containsFinalState(states: Iterable<StateId>): boolean {
    for (const state of states) {
      if (this.finalSet.has(state)) {
        return true;
      }
    }
    return false;
  }

  hasEpsilonTransitions(): boolean {
    return this.transitions.some((transition) => isEpsilon(transition.symbol));
  }

  /**
   * epsilon-closure: every state reachable from `states` using epsilon
   * transitions only, including the given states themselves.
   *
   * Implemented as the textbook stack-driven fixed point, so cycles of
   * epsilon transitions terminate instead of recursing forever.
   */
  epsilonClosure(states: Iterable<StateId>): Set<StateId> {
    const closure = new Set<StateId>();
    const stack: StateId[] = [];
    for (const state of states) {
      if (this.isState(state) && !closure.has(state)) {
        closure.add(state);
        stack.push(state);
      }
    }
    while (stack.length > 0) {
      const current = stack.pop() as StateId;
      for (const target of this.epsilonTransitionsFrom(current)) {
        if (!closure.has(target)) {
          closure.add(target);
          stack.push(target);
        }
      }
    }
    return closure;
  }

  /**
   * move(T, a): the states reachable from any state of `T` by consuming
   * exactly one `a`. No epsilon closure is applied.
   */
  move(states: Iterable<StateId>, symbol: InputSymbol): Set<StateId> {
    const result = new Set<StateId>();
    for (const state of states) {
      for (const target of this.transitionsFrom(state, symbol)) {
        result.add(target);
      }
    }
    return result;
  }

  /** One full step of the subset simulation: closure(move(closure(T), a)). */
  step(states: Iterable<StateId>, symbol: InputSymbol): Set<StateId> {
    return this.epsilonClosure(this.move(this.epsilonClosure(states), symbol));
  }

  /** The set of states the machine starts in, i.e. closure of the start state. */
  initialStates(): Set<StateId> {
    return this.epsilonClosure([this.startState]);
  }

  /** Sort a set of states into the declaration order of this automaton. */
  orderStates(states: Iterable<StateId>): StateId[] {
    const wanted = new Set(states);
    return this.states.filter((state) => wanted.has(state));
  }

  /** States reachable from the start state over any symbol, epsilon included. */
  reachableStates(): readonly StateId[] {
    const visited = new Set<StateId>([this.startState]);
    const order: StateId[] = [this.startState];
    const queue: StateId[] = [this.startState];
    const symbols: NFAInput[] = [...this.alphabet, EPSILON];
    while (queue.length > 0) {
      const current = queue.shift() as StateId;
      for (const symbol of symbols) {
        for (const target of this.transitionsFrom(current, symbol)) {
          if (!visited.has(target)) {
            visited.add(target);
            order.push(target);
            queue.push(target);
          }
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

  /** The full transition table, including the epsilon column. */
  transitionTable(): NFATransitionTable {
    const table: NFATransitionTable = {};
    const columns: NFAInput[] = [...this.alphabet, EPSILON];
    for (const state of this.states) {
      const row: Record<string, readonly StateId[]> = {};
      for (const symbol of columns) {
        row[symbolLabel(symbol)] = [...this.transitionsFrom(state, symbol)];
      }
      table[state] = row;
    }
    return table;
  }

  /**
   * Run the machine over an input word by tracking the set of current states.
   *
   * As on {@link DFA}, this exists to verify the algorithms (in particular
   * that the subset construction preserves the language).
   */
  accepts(input: readonly InputSymbol[]): boolean {
    let current: Set<StateId> = this.initialStates();
    for (const symbol of input) {
      current = this.epsilonClosure(this.move(current, symbol));
      if (current.size === 0) {
        return false;
      }
    }
    return this.containsFinalState(current);
  }

  /**
   * Node/edge data for a renderer. Every target of a non-deterministic
   * transition becomes its own directed edge, and epsilon edges are flagged
   * so they can be drawn differently (dashed, for instance).
   */
  toGraph(nodeLabel?: (id: StateId) => string): AutomatonGraph {
    const edges: RawEdge[] = [];
    const columns: NFAInput[] = [...this.alphabet, EPSILON];
    for (const state of this.states) {
      for (const symbol of columns) {
        for (const target of this.transitionsFrom(state, symbol)) {
          edges.push({
            from: state,
            to: target,
            symbol: isEpsilon(symbol) ? EPSILON_LABEL : symbol,
            isEpsilon: isEpsilon(symbol),
          });
        }
      }
    }
    return buildGraph({
      type: "NFA",
      states: this.states,
      startState: this.startState,
      finalStates: this.finalStates,
      edges,
      ...(nodeLabel ? { nodeLabel } : {}),
    });
  }

  /** The plain definition this NFA was built from, with targets normalised. */
  toDefinition(): NFADefinition {
    const transitions: NFATransition[] = [];
    const columns: NFAInput[] = [...this.alphabet, EPSILON];
    for (const state of this.states) {
      for (const symbol of columns) {
        const targets = this.transitionsFrom(state, symbol);
        if (targets.length > 0) {
          transitions.push({ from: state, symbol, to: [...targets] });
        }
      }
    }
    return {
      states: [...this.states],
      alphabet: [...this.alphabet],
      startState: this.startState,
      finalStates: [...this.finalStates],
      transitions,
    };
  }

  toJSON(): NFADefinition {
    return this.toDefinition();
  }
}
