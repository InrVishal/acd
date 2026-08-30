import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { AutomatonValidationError, DFA, type DFADefinition } from "../src/index.js";

/** Accepts binary strings containing an even number of 0s. Has self-loops on 1. */
const evenZeros: DFADefinition = {
  states: ["even", "odd"],
  alphabet: ["0", "1"],
  startState: "even",
  finalStates: ["even"],
  transitions: [
    { from: "even", symbol: "0", to: "odd" },
    { from: "even", symbol: "1", to: "even" },
    { from: "odd", symbol: "0", to: "even" },
    { from: "odd", symbol: "1", to: "odd" },
  ],
};

/** Two accepting states, plus a state nothing can reach. */
const withUnreachable: DFADefinition = {
  states: ["q0", "q1", "q2", "orphan"],
  alphabet: ["a", "b"],
  startState: "q0",
  finalStates: ["q1", "q2"],
  transitions: [
    { from: "q0", symbol: "a", to: "q1" },
    { from: "q0", symbol: "b", to: "q2" },
    { from: "q1", symbol: "a", to: "q1" },
    { from: "orphan", symbol: "a", to: "q0" },
  ],
};

describe("DFA validation", () => {
  it("accepts a well formed definition", () => {
    const result = DFA.validate(evenZeros);
    assert.equal(result.valid, true);
    assert.deepEqual(result.errors, []);
  });

  it("rejects a start state that is not declared", () => {
    const result = DFA.validate({ ...evenZeros, startState: "nope" });
    assert.equal(result.valid, false);
    assert.deepEqual(
      result.errors.map((error) => error.code),
      ["UNKNOWN_START_STATE"],
    );
  });

  it("rejects final states that are not declared", () => {
    const result = DFA.validate({ ...evenZeros, finalStates: ["even", "ghost"] });
    assert.equal(result.valid, false);
    assert.deepEqual(
      result.errors.map((error) => error.code),
      ["UNKNOWN_FINAL_STATE"],
    );
  });

  it("rejects two transitions on the same state and symbol", () => {
    const result = DFA.validate({
      ...evenZeros,
      transitions: [...evenZeros.transitions, { from: "even", symbol: "0", to: "even" }],
    });
    assert.equal(result.valid, false);
    assert.deepEqual(
      result.errors.map((error) => error.code),
      ["NONDETERMINISTIC_TRANSITION"],
    );
  });

  it("rejects an epsilon transition", () => {
    const result = DFA.validate({
      ...evenZeros,
      transitions: [
        ...evenZeros.transitions,
        { from: "even", symbol: null as unknown as string, to: "odd" },
      ],
    });
    assert.equal(result.valid, false);
    assert.deepEqual(
      result.errors.map((error) => error.code),
      ["EPSILON_TRANSITION_IN_DFA"],
    );
  });

  it("rejects an epsilon label smuggled into the alphabet", () => {
    const result = DFA.validate({ ...evenZeros, alphabet: ["0", "1", "ε"] });
    assert.equal(result.valid, false);
    assert.deepEqual(
      result.errors.map((error) => error.code),
      ["EPSILON_IN_ALPHABET"],
    );
  });

  it("reports duplicate states, duplicate symbols and unknown transition parts together", () => {
    const result = DFA.validate({
      states: ["q0", "q0"],
      alphabet: ["a", "a"],
      startState: "q0",
      finalStates: [],
      transitions: [
        { from: "q9", symbol: "a", to: "q8" },
        { from: "q0", symbol: "z", to: "q0" },
      ],
    });
    assert.equal(result.valid, false);
    assert.deepEqual(
      result.errors.map((error) => error.code),
      [
        "DUPLICATE_STATE",
        "DUPLICATE_SYMBOL",
        "UNKNOWN_TRANSITION_SOURCE",
        "UNKNOWN_TRANSITION_TARGET",
        "UNKNOWN_TRANSITION_SYMBOL",
      ],
    );
  });

  it("rejects an empty state set", () => {
    const result = DFA.validate({
      states: [],
      alphabet: ["a"],
      startState: "",
      finalStates: [],
      transitions: [],
    });
    assert.equal(result.valid, false);
    assert.deepEqual(
      result.errors.map((error) => error.code),
      ["EMPTY_STATE_SET", "MISSING_START_STATE"],
    );
  });

  it("throws a validation error carrying every issue from create()", () => {
    assert.throws(
      () => DFA.create({ ...evenZeros, startState: "nope", finalStates: ["ghost"] }),
      (error: unknown) => {
        assert.ok(error instanceof AutomatonValidationError);
        assert.deepEqual(
          error.errors.map((issue) => issue.code),
          ["UNKNOWN_START_STATE", "UNKNOWN_FINAL_STATE"],
        );
        return true;
      },
    );
  });
});

describe("DFA transition function", () => {
  const dfa = DFA.create(evenZeros);

  it("exposes the 5-tuple", () => {
    assert.deepEqual(dfa.states, ["even", "odd"]);
    assert.deepEqual(dfa.alphabet, ["0", "1"]);
    assert.equal(dfa.startState, "even");
    assert.deepEqual(dfa.finalStates, ["even"]);
    assert.equal(dfa.isFinalState("even"), true);
    assert.equal(dfa.isFinalState("odd"), false);
  });

  it("resolves single transitions, including self-loops", () => {
    assert.equal(dfa.transition("even", "0"), "odd");
    assert.equal(dfa.transition("even", "1"), "even");
    assert.equal(dfa.transition("odd", "0"), "even");
    assert.equal(dfa.transition("odd", "1"), "odd");
  });

  it("returns undefined for an undefined transition", () => {
    const partial = DFA.create(withUnreachable);
    assert.equal(partial.transition("q1", "b"), undefined);
    assert.equal(partial.transition("nowhere", "a"), undefined);
  });

  it("builds a transition table with nulls for missing entries", () => {
    assert.deepEqual(dfa.transitionTable(), {
      even: { "0": "odd", "1": "even" },
      odd: { "0": "even", "1": "odd" },
    });
    assert.deepEqual(DFA.create(withUnreachable).transitionTable(), {
      q0: { a: "q1", b: "q2" },
      q1: { a: "q1", b: null },
      q2: { a: null, b: null },
      orphan: { a: "q0", b: null },
    });
  });

  it("knows whether the transition function is total", () => {
    assert.equal(dfa.isComplete(), true);
    assert.equal(DFA.create(withUnreachable).isComplete(), false);
  });

  it("completes a partial machine with a non-accepting trap state", () => {
    const completed = DFA.create(withUnreachable).complete();
    assert.equal(completed.isComplete(), true);
    assert.ok(completed.states.includes("TRAP"));
    assert.equal(completed.isFinalState("TRAP"), false);
    assert.equal(completed.transition("q1", "b"), "TRAP");
    assert.equal(completed.transition("TRAP", "a"), "TRAP");
    assert.equal(completed.accepts(["a", "b", "a"]), false);
    assert.equal(completed.accepts(["a", "a"]), true);
  });

  it("leaves an already total machine untouched when completing", () => {
    assert.equal(dfa.complete(), dfa);
  });

  it("simulates input words", () => {
    assert.equal(dfa.accepts([]), true);
    assert.equal(dfa.accepts(["0"]), false);
    assert.equal(dfa.accepts(["0", "0"]), true);
    assert.equal(dfa.accepts(["1", "1", "1"]), true);
    assert.equal(dfa.accepts(["0", "1", "0"]), true);
    assert.equal(dfa.accepts(["x"]), false);
  });
});

describe("DFA reachability", () => {
  const dfa = DFA.create(withUnreachable);

  it("lists reachable states breadth first", () => {
    assert.deepEqual(dfa.reachableStates(), ["q0", "q1", "q2"]);
  });

  it("reports unreachable states", () => {
    assert.deepEqual(dfa.unreachableStates(), ["orphan"]);
  });

  it("removes unreachable states together with their transitions", () => {
    const trimmed = dfa.removeUnreachableStates();
    assert.deepEqual(trimmed.states, ["q0", "q1", "q2"]);
    assert.deepEqual(trimmed.finalStates, ["q1", "q2"]);
    assert.equal(trimmed.transitions.some((transition) => transition.from === "orphan"), false);
    assert.deepEqual(trimmed.unreachableStates(), []);
  });
});

describe("DFA graph data", () => {
  it("marks start and final states on the nodes", () => {
    const graph = DFA.create(evenZeros).toGraph();
    assert.equal(graph.type, "DFA");
    assert.deepEqual(graph.nodes, [
      { id: "even", label: "even", isStart: true, isFinal: true },
      { id: "odd", label: "odd", isStart: false, isFinal: false },
    ]);
    assert.equal(graph.startState, "even");
    assert.deepEqual(graph.finalStates, ["even"]);
  });

  it("flags self-loops and merges parallel symbols onto one edge", () => {
    const graph = DFA.create({
      states: ["q0", "q1"],
      alphabet: ["a", "b", "c"],
      startState: "q0",
      finalStates: ["q1"],
      transitions: [
        { from: "q0", symbol: "a", to: "q1" },
        { from: "q0", symbol: "b", to: "q1" },
        { from: "q0", symbol: "c", to: "q0" },
        { from: "q1", symbol: "a", to: "q1" },
      ],
    }).toGraph();

    assert.deepEqual(graph.edges, [
      {
        id: "q0->q1",
        from: "q0",
        to: "q1",
        symbols: ["a", "b"],
        label: "a, b",
        isSelfLoop: false,
        hasEpsilon: false,
      },
      {
        id: "q0->q0",
        from: "q0",
        to: "q0",
        symbols: ["c"],
        label: "c",
        isSelfLoop: true,
        hasEpsilon: false,
      },
      {
        id: "q1->q1",
        from: "q1",
        to: "q1",
        symbols: ["a"],
        label: "a",
        isSelfLoop: true,
        hasEpsilon: false,
      },
    ]);
  });

  it("supports custom node labels", () => {
    const graph = DFA.create(evenZeros).toGraph((id) => id.toUpperCase());
    assert.deepEqual(
      graph.nodes.map((node) => node.label),
      ["EVEN", "ODD"],
    );
  });

  it("round-trips through its definition", () => {
    const dfa = DFA.create(evenZeros);
    const rebuilt = DFA.create(dfa.toDefinition());
    assert.deepEqual(rebuilt.toDefinition(), dfa.toDefinition());
    assert.deepEqual(JSON.parse(JSON.stringify(dfa)), dfa.toDefinition());
  });
});
