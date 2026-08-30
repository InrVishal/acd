/**
 * Graph representation of an automaton.
 *
 * This is the hand-off point to any future renderer: nodes carry the flags a
 * drawing needs (start marker, double circle for final states) and edges are
 * directed, deduplicated and pre-labelled. Parallel transitions between the
 * same pair of states are merged into one edge carrying every symbol, which
 * is how automata are drawn by hand; self-loops are flagged explicitly so a
 * renderer can route them differently.
 */

import type { StateId } from "./types.js";

/** A drawable state. */
export interface GraphNode {
  readonly id: StateId;
  readonly label: string;
  readonly isStart: boolean;
  readonly isFinal: boolean;
}

/** A drawable directed transition, possibly carrying several symbols. */
export interface GraphEdge {
  readonly id: string;
  readonly from: StateId;
  readonly to: StateId;
  /** Every symbol that leads from `from` to `to`, in alphabet order, epsilon last. */
  readonly symbols: readonly string[];
  /** `symbols` joined for display, e.g. `"a, b"`. */
  readonly label: string;
  readonly isSelfLoop: boolean;
  readonly hasEpsilon: boolean;
}

/** Nodes and edges of one automaton, ready to be laid out and drawn. */
export interface AutomatonGraph {
  readonly type: "DFA" | "NFA";
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
  readonly startState: StateId;
  readonly finalStates: readonly StateId[];
}

/** One transition before parallel edges are merged. */
export interface RawEdge {
  readonly from: StateId;
  readonly to: StateId;
  /** Display label of the symbol (the epsilon label for the empty string). */
  readonly symbol: string;
  readonly isEpsilon: boolean;
}

export interface BuildGraphParams {
  readonly type: "DFA" | "NFA";
  readonly states: readonly StateId[];
  readonly startState: StateId;
  readonly finalStates: readonly StateId[];
  /** Transitions in the order they should appear on merged edge labels. */
  readonly edges: readonly RawEdge[];
  /** Optional display name for a state; defaults to its id. */
  readonly nodeLabel?: (id: StateId) => string;
}

interface MergedEdge {
  from: StateId;
  to: StateId;
  symbols: string[];
  hasEpsilon: boolean;
}

/**
 * Build a renderer-agnostic graph. Node order follows the state order of the
 * automaton and edge order follows first appearance, so the output is stable
 * across runs and can be compared in tests.
 */
export function buildGraph(params: BuildGraphParams): AutomatonGraph {
  const { type, states, startState, finalStates, edges, nodeLabel } = params;
  const finalSet = new Set(finalStates);

  const nodes: GraphNode[] = states.map((id) => ({
    id,
    label: nodeLabel ? nodeLabel(id) : id,
    isStart: id === startState,
    isFinal: finalSet.has(id),
  }));

  const merged = new Map<string, MergedEdge>();
  for (const edge of edges) {
    const key = JSON.stringify([edge.from, edge.to]);
    let entry = merged.get(key);
    if (entry === undefined) {
      entry = { from: edge.from, to: edge.to, symbols: [], hasEpsilon: false };
      merged.set(key, entry);
    }
    if (!entry.symbols.includes(edge.symbol)) {
      entry.symbols.push(edge.symbol);
    }
    if (edge.isEpsilon) {
      entry.hasEpsilon = true;
    }
  }

  const graphEdges: GraphEdge[] = [...merged.values()].map((entry) => ({
    id: `${entry.from}->${entry.to}`,
    from: entry.from,
    to: entry.to,
    symbols: entry.symbols,
    label: entry.symbols.join(", "),
    isSelfLoop: entry.from === entry.to,
    hasEpsilon: entry.hasEpsilon,
  }));

  return {
    type,
    nodes,
    edges: graphEdges,
    startState,
    finalStates: states.filter((id) => finalSet.has(id)),
  };
}
