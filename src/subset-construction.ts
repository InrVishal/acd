/**
 * NFA to DFA conversion by subset construction.
 *
 * Every state of the resulting DFA is a set of NFA states, discovered in
 * breadth-first order starting from the epsilon-closure of the NFA start
 * state. Because the worklist only ever enqueues sets that were actually
 * produced by a transition, no unreachable DFA state can be generated.
 *
 * The conversion keeps a full trace: for each subset, and for each symbol,
 * the intermediate move set, the closure of that move set, the resulting
 * subset and whether it was new. That is exactly the information a
 * step-by-step visualisation of the algorithm needs, and it is why the
 * algorithm is written out here rather than hidden inside the DFA builder.
 */

import { DFA } from "./dfa.js";
import type { AutomatonGraph } from "./graph.js";
import type { NFA } from "./nfa.js";
import type { DFADefinition, DFATransition, InputSymbol, StateId } from "./types.js";

/** Identifier used for the empty subset (the dead / trap state). */
export const DEAD_STATE_LABEL = "{}";

export interface SubsetConstructionOptions {
  /**
   * Include the empty subset as an explicit, non-accepting trap state, making
   * the resulting transition function total. Defaults to `false`, which
   * yields the smaller partial DFA containing only useful states.
   */
  readonly includeDeadState?: boolean;
  /** Identifier to use for the empty subset. Defaults to {@link DEAD_STATE_LABEL}. */
  readonly deadStateLabel?: string;
}

/** What happened for one symbol while processing one subset. */
export interface SubsetMove {
  readonly symbol: InputSymbol;
  /** move(T, a): targets reached by consuming the symbol, before closure. */
  readonly moveResult: readonly StateId[];
  /** epsilon-closure(move(T, a)): the resulting subset of NFA states. */
  readonly closure: readonly StateId[];
  /** Identifier of the DFA state for `closure`, or `null` if it was dropped. */
  readonly target: StateId | null;
  /** True when this move discovered a subset that had not been seen before. */
  readonly discoveredNewState: boolean;
}

/** One iteration of the algorithm: one subset taken off the worklist. */
export interface SubsetStep {
  /** Processing order, starting at 0 for the start state. */
  readonly order: number;
  /** Identifier of the DFA state, e.g. `"{q0,q1}"`. */
  readonly dfaState: StateId;
  /** The NFA states it stands for, in NFA declaration order. */
  readonly nfaStates: readonly StateId[];
  readonly isStart: boolean;
  readonly isFinal: boolean;
  /** One entry per alphabet symbol, in alphabet order. */
  readonly moves: readonly SubsetMove[];
}

/** Everything the conversion produced, including its own trace. */
export interface ConversionResult {
  /** The converted, validated DFA. */
  readonly dfa: DFA;
  /** DFA state identifier to the NFA states it represents. */
  readonly stateMap: Readonly<Record<StateId, readonly StateId[]>>;
  /** The subsets in discovery order; `steps[i]` explains `dfa.states[i]`. */
  readonly steps: readonly SubsetStep[];
  /** epsilon-closure of the NFA start state, i.e. the first subset. */
  readonly initialClosure: readonly StateId[];
  /** The alphabet the DFA was built over (the NFA alphabet, without epsilon). */
  readonly alphabet: readonly InputSymbol[];
  /** Identifier of the trap state if one was materialised, else `null`. */
  readonly deadState: StateId | null;
  /** NFA states no input can reach; they cannot appear in any subset. */
  readonly unreachableNFAStates: readonly StateId[];
}

/** Render a set of NFA states as a DFA state identifier, e.g. `"{q0,q1}"`. */
export function formatStateSet(states: readonly StateId[], emptyLabel = DEAD_STATE_LABEL): StateId {
  return states.length === 0 ? emptyLabel : `{${states.join(",")}}`;
}

/**
 * Convert an NFA into an equivalent DFA.
 *
 * The two machines accept exactly the same language; the DFA states are the
 * subsets of NFA states that are actually reachable.
 */
export function convertNFAToDFA(nfa: NFA, options: SubsetConstructionOptions = {}): ConversionResult {
  const includeDeadState = options.includeDeadState ?? false;
  const deadStateLabel = options.deadStateLabel ?? DEAD_STATE_LABEL;
  const alphabet = [...nfa.alphabet];

  const initialClosure = nfa.orderStates(nfa.initialStates());
  const startId = formatStateSet(initialClosure, deadStateLabel);

  const stateMap = new Map<StateId, readonly StateId[]>();
  const dfaStates: StateId[] = [];
  const finalStates: StateId[] = [];
  const transitions: DFATransition[] = [];
  const steps: SubsetStep[] = [];
  const queue: StateId[] = [];
  let deadState: StateId | null = null;

  const register = (subset: readonly StateId[]): { id: StateId; isNew: boolean } => {
    const id = formatStateSet(subset, deadStateLabel);
    if (stateMap.has(id)) {
      return { id, isNew: false };
    }
    stateMap.set(id, subset);
    dfaStates.push(id);
    if (nfa.containsFinalState(subset)) {
      finalStates.push(id);
    }
    if (subset.length === 0) {
      deadState = id;
    }
    queue.push(id);
    return { id, isNew: true };
  };

  register(initialClosure);

  let order = 0;
  while (queue.length > 0) {
    const dfaState = queue.shift() as StateId;
    const subset = stateMap.get(dfaState) ?? [];
    const moves: SubsetMove[] = [];

    for (const symbol of alphabet) {
      const moveResult = nfa.orderStates(nfa.move(subset, symbol));
      const closure = nfa.orderStates(nfa.epsilonClosure(moveResult));

      if (closure.length === 0 && !includeDeadState) {
        // The empty subset is a trap state: reaching it means the input can
        // never be accepted. Leaving it out keeps the DFA partial but small.
        moves.push({
          symbol,
          moveResult,
          closure,
          target: null,
          discoveredNewState: false,
        });
        continue;
      }

      const { id, isNew } = register(closure);
      transitions.push({ from: dfaState, symbol, to: id });
      moves.push({
        symbol,
        moveResult,
        closure,
        target: id,
        discoveredNewState: isNew,
      });
    }

    steps.push({
      order,
      dfaState,
      nfaStates: subset,
      isStart: dfaState === startId,
      isFinal: nfa.containsFinalState(subset),
      moves,
    });
    order += 1;
  }

  const definition: DFADefinition = {
    states: dfaStates,
    alphabet,
    startState: startId,
    finalStates,
    transitions,
  };

  return {
    dfa: DFA.create(definition),
    stateMap: Object.fromEntries(stateMap),
    steps,
    initialClosure,
    alphabet,
    deadState,
    unreachableNFAStates: [...nfa.unreachableStates()],
  };
}

/** Convenience wrapper: the graph of the DFA produced by a conversion. */
export function conversionGraph(result: ConversionResult): AutomatonGraph {
  return result.dfa.toGraph();
}
