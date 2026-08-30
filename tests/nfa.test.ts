import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { AutomatonValidationError, EPSILON, NFA, type NFADefinition } from "../src/index.js";

/** Classic (a|b)* a b b NFA: non-deterministic on `a`, self-loops on the start. */
const abbNFA: NFADefinition = {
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
};

/** Accepts a* b* c*, written with epsilon transitions between the three blocks. */
const epsilonNFA: NFADefinition = {
  states: ["s0", "s1", "s2"],
  alphabet: ["a", "b", "c"],
  startState: "s0",
  finalStates: ["s2"],
  transitions: [
    { from: "s0", symbol: "a", to: "s0" },
    { from: "s0", symbol: EPSILON, to: "s1" },
    { from: "s1", symbol: "b", to: "s1" },
    { from: "s1", symbol: EPSILON, to: "s2" },
    { from: "s2", symbol: "c", to: "s2" },
  ],
};

describe("NFA validation", () => {
  it("accepts non-deterministic and epsilon transitions", () => {
    assert.equal(NFA.validate(abbNFA).valid, true);
    assert.equal(NFA.validate(epsilonNFA).valid, true);
  });

  it("rejects unknown states and symbols in transitions", () => {
    const result = NFA.validate({
      ...abbNFA,
      transitions: [
        { from: "ghost", symbol: "a", to: "q0" },
        { from: "q0", symbol: "z", to: "q1" },
        { from: "q0", symbol: "a", to: ["q1", "nowhere"] },
      ],
    });
    assert.equal(result.valid, false);
    assert.deepEqual(
      result.errors.map((error) => error.code),
      ["UNKNOWN_TRANSITION_SOURCE", "UNKNOWN_TRANSITION_SYMBOL", "UNKNOWN_TRANSITION_TARGET"],
    );
  });

  it("rejects a transition with no target", () => {
    const result = NFA.validate({
      ...abbNFA,
      transitions: [{ from: "q0", symbol: EPSILON, to: [] }],
    });
    assert.equal(result.valid, false);
    assert.deepEqual(
      result.errors.map((error) => error.code),
      ["EMPTY_TRANSITION_TARGET"],
    );
  });

  it("rejects an unknown start state and unknown final states", () => {
    const result = NFA.validate({ ...abbNFA, startState: "x", finalStates: ["q3", "y"] });
    assert.equal(result.valid, false);
    assert.deepEqual(
      result.errors.map((error) => error.code),
      ["UNKNOWN_START_STATE", "UNKNOWN_FINAL_STATE"],
    );
  });

  it("throws from create() on an invalid definition", () => {
    assert.throws(
      () => NFA.create({ ...abbNFA, startState: "x" }),
      (error: unknown) => error instanceof AutomatonValidationError,
    );
  });
});

describe("NFA transition relation", () => {
  const nfa = NFA.create(abbNFA);

  it("returns every target of one state and symbol", () => {
    assert.deepEqual(nfa.transitionsFrom("q0", "a"), ["q0", "q1"]);
    assert.deepEqual(nfa.transitionsFrom("q0", "b"), ["q0"]);
    assert.deepEqual(nfa.transitionsFrom("q3", "a"), []);
    assert.deepEqual(nfa.transitionsFrom("unknown", "a"), []);
  });

  it("merges transitions declared on separate lines", () => {
    const split = NFA.create({
      ...abbNFA,
      transitions: [
        { from: "q0", symbol: "a", to: "q0" },
        { from: "q0", symbol: "a", to: "q1" },
        { from: "q0", symbol: "a", to: "q1" },
      ],
    });
    assert.deepEqual(split.transitionsFrom("q0", "a"), ["q0", "q1"]);
  });

  it("builds a transition table with an epsilon column", () => {
    assert.deepEqual(nfa.transitionTable(), {
      q0: { a: ["q0", "q1"], b: ["q0"], "ε": [] },
      q1: { a: [], b: ["q2"], "ε": [] },
      q2: { a: [], b: ["q3"], "ε": [] },
      q3: { a: [], b: [], "ε": [] },
    });
  });

  it("computes move() without applying any closure", () => {
    assert.deepEqual([...nfa.move(["q0"], "a")], ["q0", "q1"]);
    assert.deepEqual([...nfa.move(["q0", "q1"], "b")], ["q0", "q2"]);
    assert.deepEqual([...nfa.move(["q3"], "b")], []);
  });

  it("simulates words over the set of current states", () => {
    assert.equal(nfa.accepts(["a", "b", "b"]), true);
    assert.equal(nfa.accepts(["a", "b", "a", "b", "b"]), true);
    assert.equal(nfa.accepts(["a", "b"]), false);
    assert.equal(nfa.accepts([]), false);
  });

  it("reports that it has no epsilon transitions", () => {
    assert.equal(nfa.hasEpsilonTransitions(), false);
  });
});

describe("NFA epsilon closure", () => {
  const nfa = NFA.create(epsilonNFA);

  it("follows chains of epsilon transitions", () => {
    assert.deepEqual(nfa.orderStates(nfa.epsilonClosure(["s0"])), ["s0", "s1", "s2"]);
    assert.deepEqual(nfa.orderStates(nfa.epsilonClosure(["s1"])), ["s1", "s2"]);
    assert.deepEqual(nfa.orderStates(nfa.epsilonClosure(["s2"])), ["s2"]);
  });

  it("always contains the states it started from", () => {
    assert.deepEqual(nfa.orderStates(nfa.epsilonClosure(["s2", "s1"])), ["s1", "s2"]);
    assert.deepEqual([...nfa.epsilonClosure([])], []);
  });

  it("ignores states that do not belong to the automaton", () => {
    assert.deepEqual([...nfa.epsilonClosure(["nope"])], []);
  });

  it("terminates on cycles of epsilon transitions", () => {
    const cyclic = NFA.create({
      states: ["a", "b", "c"],
      alphabet: ["x"],
      startState: "a",
      finalStates: ["c"],
      transitions: [
        { from: "a", symbol: EPSILON, to: "b" },
        { from: "b", symbol: EPSILON, to: "c" },
        { from: "c", symbol: EPSILON, to: "a" },
      ],
    });
    assert.deepEqual(cyclic.orderStates(cyclic.epsilonClosure(["b"])), ["a", "b", "c"]);
    assert.equal(cyclic.accepts([]), true);
  });

  it("handles an epsilon self-loop", () => {
    const selfLoop = NFA.create({
      states: ["q0"],
      alphabet: ["a"],
      startState: "q0",
      finalStates: ["q0"],
      transitions: [
        { from: "q0", symbol: EPSILON, to: "q0" },
        { from: "q0", symbol: "a", to: "q0" },
      ],
    });
    assert.deepEqual([...selfLoop.epsilonClosure(["q0"])], ["q0"]);
    assert.equal(selfLoop.accepts(["a", "a"]), true);
  });

  it("uses the closure of the start state as the initial state set", () => {
    assert.deepEqual(nfa.orderStates(nfa.initialStates()), ["s0", "s1", "s2"]);
  });

  it("steps with closure applied before and after move()", () => {
    assert.deepEqual(nfa.orderStates(nfa.step(["s0"], "b")), ["s1", "s2"]);
    assert.deepEqual(nfa.orderStates(nfa.step(["s0"], "c")), ["s2"]);
    assert.deepEqual(nfa.orderStates(nfa.step(["s2"], "a")), []);
  });

  it("accepts words spanning the epsilon transitions", () => {
    assert.equal(nfa.hasEpsilonTransitions(), true);
    assert.equal(nfa.accepts([]), true);
    assert.equal(nfa.accepts(["a", "a", "b", "c"]), true);
    assert.equal(nfa.accepts(["c"]), true);
    assert.equal(nfa.accepts(["b", "a"]), false);
  });

  it("includes the epsilon column in the transition table", () => {
    assert.deepEqual(nfa.transitionTable()["s0"], { a: ["s0"], b: [], c: [], "ε": ["s1"] });
  });
});

describe("NFA reachability and multiple final states", () => {
  const nfa = NFA.create({
    states: ["q0", "q1", "q2", "island"],
    alphabet: ["a"],
    startState: "q0",
    finalStates: ["q1", "q2"],
    transitions: [
      { from: "q0", symbol: "a", to: ["q1", "q2"] },
      { from: "island", symbol: "a", to: "q0" },
    ],
  });

  it("keeps every declared final state, in declaration order", () => {
    assert.deepEqual(nfa.finalStates, ["q1", "q2"]);
    assert.equal(nfa.containsFinalState(["q0", "q2"]), true);
    assert.equal(nfa.containsFinalState(["q0", "island"]), false);
  });

  it("reports states no input can reach", () => {
    assert.deepEqual(nfa.reachableStates(), ["q0", "q1", "q2"]);
    assert.deepEqual(nfa.unreachableStates(), ["island"]);
  });
});

describe("NFA graph data", () => {
  it("emits one directed edge per target and marks start and final states", () => {
    const graph = NFA.create(abbNFA).toGraph();
    assert.equal(graph.type, "NFA");
    assert.deepEqual(graph.nodes, [
      { id: "q0", label: "q0", isStart: true, isFinal: false },
      { id: "q1", label: "q1", isStart: false, isFinal: false },
      { id: "q2", label: "q2", isStart: false, isFinal: false },
      { id: "q3", label: "q3", isStart: false, isFinal: true },
    ]);
    assert.deepEqual(
      graph.edges.map((edge) => [edge.id, edge.label, edge.isSelfLoop]),
      [
        ["q0->q0", "a, b", true],
        ["q0->q1", "a", false],
        ["q1->q2", "b", false],
        ["q2->q3", "b", false],
      ],
    );
    assert.equal(
      graph.edges.every((edge) => !edge.hasEpsilon),
      true,
    );
  });

  it("labels and flags epsilon edges", () => {
    const graph = NFA.create(epsilonNFA).toGraph();
    const epsilonEdges = graph.edges.filter((edge) => edge.hasEpsilon);
    assert.deepEqual(
      epsilonEdges.map((edge) => [edge.from, edge.to, edge.label]),
      [
        ["s0", "s1", "ε"],
        ["s1", "s2", "ε"],
      ],
    );
    const selfLoops = graph.edges.filter((edge) => edge.isSelfLoop);
    assert.deepEqual(
      selfLoops.map((edge) => edge.id),
      ["s0->s0", "s1->s1", "s2->s2"],
    );
  });

  it("round-trips through its definition", () => {
    const nfa = NFA.create(epsilonNFA);
    const rebuilt = NFA.create(nfa.toDefinition());
    assert.deepEqual(rebuilt.toDefinition(), nfa.toDefinition());
    assert.deepEqual(rebuilt.transitionTable(), nfa.transitionTable());
  });
});
