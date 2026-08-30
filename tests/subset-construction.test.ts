import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  DEAD_STATE_LABEL,
  EPSILON,
  NFA,
  conversionGraph,
  convertNFAToDFA,
  formatStateSet,
  type InputSymbol,
  type NFADefinition,
} from "../src/index.js";

/** Every word over `alphabet` up to `maxLength`, shortest first. */
function words(alphabet: readonly InputSymbol[], maxLength: number): InputSymbol[][] {
  let level: InputSymbol[][] = [[]];
  const all: InputSymbol[][] = [[]];
  for (let length = 1; length <= maxLength; length += 1) {
    const next: InputSymbol[][] = [];
    for (const word of level) {
      for (const symbol of alphabet) {
        next.push([...word, symbol]);
      }
    }
    all.push(...next);
    level = next;
  }
  return all;
}

/** The converted DFA must accept exactly the language of the source NFA. */
function assertSameLanguage(nfa: NFA, dfa: { accepts(word: readonly InputSymbol[]): boolean }): void {
  for (const word of words([...nfa.alphabet], 5)) {
    assert.equal(
      dfa.accepts(word),
      nfa.accepts(word),
      `disagreement on "${word.join("")}"`,
    );
  }
}

/** Classic (a|b)* a b b NFA. */
const abbNFA = NFA.create({
  states: ["q0", "q1", "q2", "q3"],
  alphabet: ["a", "b"],
  startState: "q0",
  finalStates: ["q3"],
  transitions: [
    { from: "q0", symbol: "a", to: ["q0", "q1"] },
    { from: "q0", symbol: "b", to: "q0" },
    { from: "q1", symbol: "b", to: "q2" },
    { from: "q2", symbol: "b", to: "q3" },
  ],
});

/** Thompson construction of (a|b)* a b b: epsilon transitions everywhere. */
const thompsonNFA: NFADefinition = {
  states: ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"],
  alphabet: ["a", "b"],
  startState: "0",
  finalStates: ["10"],
  transitions: [
    { from: "0", symbol: EPSILON, to: ["1", "7"] },
    { from: "1", symbol: EPSILON, to: ["2", "4"] },
    { from: "2", symbol: "a", to: "3" },
    { from: "3", symbol: EPSILON, to: "6" },
    { from: "4", symbol: "b", to: "5" },
    { from: "5", symbol: EPSILON, to: "6" },
    { from: "6", symbol: EPSILON, to: ["1", "7"] },
    { from: "7", symbol: "a", to: "8" },
    { from: "8", symbol: "b", to: "9" },
    { from: "9", symbol: "b", to: "10" },
  ],
};

describe("formatStateSet", () => {
  it("renders a subset as a braced list", () => {
    assert.equal(formatStateSet(["q0", "q1"]), "{q0,q1}");
    assert.equal(formatStateSet(["q0"]), "{q0}");
  });

  it("renders the empty subset with the dead state label", () => {
    assert.equal(formatStateSet([]), DEAD_STATE_LABEL);
    assert.equal(formatStateSet([], "DEAD"), "DEAD");
  });
});

describe("subset construction without epsilon transitions", () => {
  const result = convertNFAToDFA(abbNFA);

  it("generates DFA states as sets of NFA states", () => {
    assert.deepEqual(result.dfa.states, ["{q0}", "{q0,q1}", "{q0,q2}", "{q0,q3}"]);
    assert.deepEqual(result.stateMap, {
      "{q0}": ["q0"],
      "{q0,q1}": ["q0", "q1"],
      "{q0,q2}": ["q0", "q2"],
      "{q0,q3}": ["q0", "q3"],
    });
  });

  it("starts from the epsilon closure of the NFA start state", () => {
    assert.deepEqual(result.initialClosure, ["q0"]);
    assert.equal(result.dfa.startState, "{q0}");
  });

  it("marks exactly the subsets containing an NFA final state as final", () => {
    assert.deepEqual(result.dfa.finalStates, ["{q0,q3}"]);
  });

  it("produces the complete transition table", () => {
    assert.deepEqual(result.dfa.transitionTable(), {
      "{q0}": { a: "{q0,q1}", b: "{q0}" },
      "{q0,q1}": { a: "{q0,q1}", b: "{q0,q2}" },
      "{q0,q2}": { a: "{q0,q1}", b: "{q0,q3}" },
      "{q0,q3}": { a: "{q0,q1}", b: "{q0}" },
    });
    assert.equal(result.dfa.isComplete(), true);
  });

  it("accepts the same language as the NFA", () => {
    assertSameLanguage(abbNFA, result.dfa);
    assert.equal(result.dfa.accepts(["a", "b", "b"]), true);
    assert.equal(result.dfa.accepts(["b", "a", "a", "b", "b"]), true);
    assert.equal(result.dfa.accepts(["a", "b"]), false);
  });

  it("records one step per subset, with the move and closure of each symbol", () => {
    assert.deepEqual(
      result.steps.map((step) => step.dfaState),
      result.dfa.states,
    );
    const [first, second] = result.steps;
    assert.ok(first && second);

    assert.deepEqual(first, {
      order: 0,
      dfaState: "{q0}",
      nfaStates: ["q0"],
      isStart: true,
      isFinal: false,
      moves: [
        {
          symbol: "a",
          moveResult: ["q0", "q1"],
          closure: ["q0", "q1"],
          target: "{q0,q1}",
          discoveredNewState: true,
        },
        {
          symbol: "b",
          moveResult: ["q0"],
          closure: ["q0"],
          target: "{q0}",
          discoveredNewState: false,
        },
      ],
    });

    assert.equal(second.order, 1);
    assert.equal(second.isStart, false);
    assert.deepEqual(second.moves.map((move) => move.target), ["{q0,q1}", "{q0,q2}"]);
    assert.deepEqual(second.moves.map((move) => move.discoveredNewState), [false, true]);

    const finalStep = result.steps.find((step) => step.dfaState === "{q0,q3}");
    assert.equal(finalStep?.isFinal, true);
  });

  it("needs no dead state when the transition function is already total", () => {
    assert.equal(result.deadState, null);
    assert.deepEqual(result.unreachableNFAStates, []);
    assert.deepEqual(result.alphabet, ["a", "b"]);
  });
});

describe("subset construction with epsilon transitions", () => {
  const nfa = NFA.create(thompsonNFA);
  const result = convertNFAToDFA(nfa);

  it("uses the epsilon closure of the start state as the first subset", () => {
    assert.deepEqual(result.initialClosure, ["0", "1", "2", "4", "7"]);
    assert.equal(result.dfa.startState, "{0,1,2,4,7}");
  });

  it("finds the five subsets of the textbook conversion", () => {
    assert.deepEqual(result.dfa.states, [
      "{0,1,2,4,7}",
      "{1,2,3,4,6,7,8}",
      "{1,2,4,5,6,7}",
      "{1,2,4,5,6,7,9}",
      "{1,2,4,5,6,7,10}",
    ]);
    assert.deepEqual(result.dfa.finalStates, ["{1,2,4,5,6,7,10}"]);
  });

  it("builds the textbook transition table", () => {
    assert.deepEqual(result.dfa.transitionTable(), {
      "{0,1,2,4,7}": { a: "{1,2,3,4,6,7,8}", b: "{1,2,4,5,6,7}" },
      "{1,2,3,4,6,7,8}": { a: "{1,2,3,4,6,7,8}", b: "{1,2,4,5,6,7,9}" },
      "{1,2,4,5,6,7}": { a: "{1,2,3,4,6,7,8}", b: "{1,2,4,5,6,7}" },
      "{1,2,4,5,6,7,9}": { a: "{1,2,3,4,6,7,8}", b: "{1,2,4,5,6,7,10}" },
      "{1,2,4,5,6,7,10}": { a: "{1,2,3,4,6,7,8}", b: "{1,2,4,5,6,7}" },
    });
  });

  it("keeps move() and its closure apart in the trace", () => {
    const first = result.steps[0];
    assert.ok(first);
    const onA = first.moves.find((move) => move.symbol === "a");
    assert.deepEqual(onA?.moveResult, ["3", "8"]);
    assert.deepEqual(onA?.closure, ["1", "2", "3", "4", "6", "7", "8"]);
    assert.equal(onA?.target, "{1,2,3,4,6,7,8}");
    assert.equal(onA?.discoveredNewState, true);
  });

  it("accepts the same language as the NFA", () => {
    assertSameLanguage(nfa, result.dfa);
  });
});

describe("subset construction edge cases", () => {
  it("omits the dead state by default and materialises it on request", () => {
    const nfa = NFA.create({
      states: ["p", "q"],
      alphabet: ["a", "b"],
      startState: "p",
      finalStates: ["q"],
      transitions: [{ from: "p", symbol: "a", to: "q" }],
    });

    const partial = convertNFAToDFA(nfa);
    assert.deepEqual(partial.dfa.states, ["{p}", "{q}"]);
    assert.equal(partial.deadState, null);
    assert.equal(partial.dfa.isComplete(), false);
    assert.equal(partial.dfa.transition("{p}", "b"), undefined);
    const droppedMove = partial.steps[0]?.moves.find((move) => move.symbol === "b");
    assert.deepEqual(droppedMove?.moveResult, []);
    assert.deepEqual(droppedMove?.closure, []);
    assert.equal(droppedMove?.target, null);

    const total = convertNFAToDFA(nfa, { includeDeadState: true });
    assert.deepEqual(total.dfa.states, ["{p}", "{q}", DEAD_STATE_LABEL]);
    assert.equal(total.deadState, DEAD_STATE_LABEL);
    assert.equal(total.dfa.isComplete(), true);
    assert.equal(total.dfa.isFinalState(DEAD_STATE_LABEL), false);
    assert.equal(total.dfa.transition(DEAD_STATE_LABEL, "a"), DEAD_STATE_LABEL);
    assertSameLanguage(nfa, total.dfa);
    assertSameLanguage(nfa, partial.dfa);
  });

  it("honours a custom dead state label", () => {
    const nfa = NFA.create({
      states: ["p"],
      alphabet: ["a"],
      startState: "p",
      finalStates: ["p"],
      transitions: [],
    });
    const result = convertNFAToDFA(nfa, { includeDeadState: true, deadStateLabel: "DEAD" });
    assert.deepEqual(result.dfa.states, ["{p}", "DEAD"]);
    assert.equal(result.deadState, "DEAD");
  });

  it("never generates a DFA state that no input can reach", () => {
    const nfa = NFA.create({
      states: ["q0", "q1", "island"],
      alphabet: ["a"],
      startState: "q0",
      finalStates: ["q1", "island"],
      transitions: [
        { from: "q0", symbol: "a", to: "q1" },
        { from: "island", symbol: "a", to: "island" },
      ],
    });
    const result = convertNFAToDFA(nfa);

    assert.deepEqual(result.dfa.states, ["{q0}", "{q1}"]);
    assert.deepEqual(result.dfa.unreachableStates(), []);
    assert.deepEqual(result.unreachableNFAStates, ["island"]);
    assert.equal(
      Object.values(result.stateMap).some((subset) => subset.includes("island")),
      false,
    );
  });

  it("keeps every subset that contains any of several final states", () => {
    const nfa = NFA.create({
      states: ["s", "even", "odd"],
      alphabet: ["a"],
      startState: "s",
      finalStates: ["even", "odd"],
      transitions: [
        { from: "s", symbol: EPSILON, to: ["even", "odd"] },
        { from: "even", symbol: "a", to: "odd" },
        { from: "odd", symbol: "a", to: "even" },
      ],
    });
    const result = convertNFAToDFA(nfa);
    assert.deepEqual(result.dfa.states, ["{s,even,odd}", "{even,odd}"]);
    assert.deepEqual(result.dfa.finalStates, ["{s,even,odd}", "{even,odd}"]);
    assertSameLanguage(nfa, result.dfa);
  });

  it("handles an NFA whose start state is also its only final state", () => {
    const nfa = NFA.create({
      states: ["q0"],
      alphabet: ["a"],
      startState: "q0",
      finalStates: ["q0"],
      transitions: [{ from: "q0", symbol: "a", to: "q0" }],
    });
    const result = convertNFAToDFA(nfa);
    assert.deepEqual(result.dfa.states, ["{q0}"]);
    assert.deepEqual(result.dfa.finalStates, ["{q0}"]);
    assert.equal(result.dfa.transition("{q0}", "a"), "{q0}");
    assert.equal(result.steps.length, 1);
    assert.equal(result.steps[0]?.isStart, true);
    assert.equal(result.steps[0]?.isFinal, true);
  });

  it("handles an NFA that accepts nothing", () => {
    const nfa = NFA.create({
      states: ["q0", "q1"],
      alphabet: ["a"],
      startState: "q0",
      finalStates: ["q1"],
      transitions: [{ from: "q0", symbol: "a", to: "q0" }],
    });
    const result = convertNFAToDFA(nfa);
    assert.deepEqual(result.dfa.states, ["{q0}"]);
    assert.deepEqual(result.dfa.finalStates, []);
    assert.equal(result.dfa.accepts([]), false);
    assert.equal(result.dfa.accepts(["a", "a"]), false);
  });

  it("handles an NFA with an empty alphabet, driven only by epsilon transitions", () => {
    const nfa = NFA.create({
      states: ["q0", "q1"],
      alphabet: [],
      startState: "q0",
      finalStates: ["q1"],
      transitions: [{ from: "q0", symbol: EPSILON, to: "q1" }],
    });
    const result = convertNFAToDFA(nfa);
    assert.deepEqual(result.dfa.states, ["{q0,q1}"]);
    assert.deepEqual(result.dfa.finalStates, ["{q0,q1}"]);
    assert.deepEqual(result.dfa.transitions, []);
    assert.deepEqual(result.steps[0]?.moves, []);
    assert.equal(result.dfa.accepts([]), true);
  });

  it("collapses an epsilon cycle into a single DFA state", () => {
    const nfa = NFA.create({
      states: ["a", "b", "c"],
      alphabet: ["x"],
      startState: "a",
      finalStates: ["c"],
      transitions: [
        { from: "a", symbol: EPSILON, to: "b" },
        { from: "b", symbol: EPSILON, to: "c" },
        { from: "c", symbol: EPSILON, to: "a" },
        { from: "b", symbol: "x", to: "b" },
      ],
    });
    const result = convertNFAToDFA(nfa);
    assert.deepEqual(result.dfa.states, ["{a,b,c}"]);
    assert.equal(result.dfa.transition("{a,b,c}", "x"), "{a,b,c}");
    assertSameLanguage(nfa, result.dfa);
  });
});

describe("graph data for the converted DFA", () => {
  const result = convertNFAToDFA(abbNFA);
  const graph = conversionGraph(result);

  it("names every node after the subset it stands for", () => {
    assert.equal(graph.type, "DFA");
    assert.deepEqual(
      graph.nodes.map((node) => node.id),
      ["{q0}", "{q0,q1}", "{q0,q2}", "{q0,q3}"],
    );
    assert.deepEqual(
      graph.nodes.filter((node) => node.isStart).map((node) => node.id),
      ["{q0}"],
    );
    assert.deepEqual(
      graph.nodes.filter((node) => node.isFinal).map((node) => node.id),
      ["{q0,q3}"],
    );
  });

  it("carries directed edges, self-loops included", () => {
    assert.deepEqual(
      graph.edges.map((edge) => [edge.from, edge.to, edge.label, edge.isSelfLoop]),
      [
        ["{q0}", "{q0,q1}", "a", false],
        ["{q0}", "{q0}", "b", true],
        ["{q0,q1}", "{q0,q1}", "a", true],
        ["{q0,q1}", "{q0,q2}", "b", false],
        ["{q0,q2}", "{q0,q1}", "a", false],
        ["{q0,q2}", "{q0,q3}", "b", false],
        ["{q0,q3}", "{q0,q1}", "a", false],
        ["{q0,q3}", "{q0}", "b", false],
      ],
    );
    assert.equal(
      graph.edges.every((edge) => !edge.hasEpsilon),
      true,
    );
  });

  it("matches the graph produced by the DFA itself", () => {
    assert.deepEqual(graph, result.dfa.toGraph());
  });
});
