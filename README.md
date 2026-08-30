# acd — Automata algorithms

Backend/algorithm code for finite automata: a DFA model, an NFA model with
ε-transitions, and the subset construction that converts an NFA into an
equivalent DFA. Every model can emit plain node/edge graph data, so a
visualisation can be built on top later without touching these algorithms.

There is no UI, no server, no database and no runtime dependency — TypeScript
and the Node test runner are the only tooling.

## Layout

| File | Contents |
| --- | --- |
| [src/types.ts](src/types.ts) | States, alphabet, start/final states, DFA and NFA transitions, ε, validation types |
| [src/validation.ts](src/validation.ts) | `validateDFA` / `validateNFA`, pure functions returning every issue found |
| [src/graph.ts](src/graph.ts) | `GraphNode`, `GraphEdge`, `AutomatonGraph` and the shared graph builder |
| [src/dfa.ts](src/dfa.ts) | `DFA`: transition function, table, reachability, completion, graph export |
| [src/nfa.ts](src/nfa.ts) | `NFA`: multi-target transitions, ε-closure, `move`, table, graph export |
| [src/subset-construction.ts](src/subset-construction.ts) | `convertNFAToDFA`: subset construction with a full step-by-step trace |
| [src/index.ts](src/index.ts) | Public API |
| [tests/](tests/) | Unit tests for all three algorithms |

## Usage

```ts
import { EPSILON, NFA, convertNFAToDFA } from "acd";

const nfa = NFA.create({
  states: ["q0", "q1", "q2"],
  alphabet: ["a", "b"],
  startState: "q0",
  finalStates: ["q2"],
  transitions: [
    { from: "q0", symbol: "a", to: ["q0", "q1"] }, // non-deterministic
    { from: "q0", symbol: EPSILON, to: "q1" },     // ε-transition
    { from: "q1", symbol: "b", to: "q2" },
  ],
});

nfa.epsilonClosure(["q0"]);   // Set { "q0", "q1" }
nfa.toGraph();                // nodes + directed edges, ε edges flagged

const { dfa, stateMap, steps } = convertNFAToDFA(nfa);
dfa.transitionTable();        // the converted transition table
stateMap["{q0,q1}"];          // the NFA states behind a DFA state
steps;                        // one entry per subset: move, ε-closure, target
dfa.toGraph();                // graph data for the converted DFA
```

### Design notes

- ε is modelled as `null` in transition definitions (`EPSILON`), never as a
  character, so no printable symbol is reserved. `"ε"` is used for display.
- Definitions are plain JSON-serialisable objects; `DFA.validate` /
  `NFA.validate` report *every* problem instead of only the first.
- A DFA may be partial; `isComplete()` and `complete()` make the difference
  explicit rather than silently adding trap states.
- The subset construction discovers states breadth-first from the ε-closure of
  the start state, so unreachable DFA states are never generated. The empty
  subset is omitted by default and can be materialised as an explicit trap
  state with `{ includeDeadState: true }`.
- `ConversionResult.steps` records, per subset and per symbol, `move(T, a)`,
  its ε-closure, the resulting DFA state and whether that state was new —
  enough to animate the conversion later.
- `accepts()` on `DFA` and `NFA` exists to verify the algorithms against each
  other in the tests (an NFA and its converted DFA must accept the same
  language); it is not a user-facing string-testing feature.

## Commands

```sh
npm install     # devDependencies only: typescript and @types/node
npm run build   # compile to dist/
npm test        # build, then run the unit tests
npm run typecheck
```
