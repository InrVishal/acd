# ACD
# Automata Theory & Subset Construction in Python

An implementation and visualization of **Deterministic Finite Automata (DFA)**, **Non-Deterministic Finite Automata (NFA)** with **ε-transitions**, and the **Subset Construction Algorithm (NFA to DFA Conversion)** using Python and Graphviz.

---

##  Project Highlights

- **DFA Implementation:** Formal definition using 5-tuples (states, alphabet, transition function, start state, final states), validation of the definition, transition table, reachability analysis and state diagram generation.
- **NFA Simulation:** Handles branching transitions where a state-symbol pair leads to multiple potential states or the empty set ($\emptyset$), plus **ε-transitions** and the **ε-closure** they induce.
- **NFA $\rightarrow$ DFA Conversion (Subset Construction):**
  - Explores reachable composite states starting from $\text{ε-closure}(\{q_0\})$ using a queue-based approach, so unreachable DFA states are never generated.
  - Automatically identifies final accepting states containing any original NFA final state.
  - Keeps a step-by-step trace of every `move` and `ε-closure`, so the conversion itself can be shown as a table or animated later.
  - Generates side-by-side visual graphs and transition tables for comparison.

---

## Notebook Structure

| Section | Description |
| :--- | :--- |
| **1. Basic DFA** | Defines a 3-state DFA, prints its transition table and generates its directed state graph. |
| **2. NFA** | Demonstrates set-valued transition mappings for non-deterministic behavior, then an ε-NFA with its ε-closures. |
| **3. NFA to DFA Converter** | Runs the subset construction, prints the step-by-step trace and the converted transition table, and renders both state machines. |

The notebook is [`ACD_ELA_D6.ipynb`](ACD_ELA_D6.ipynb). The algorithms themselves live in the `automata` package, so they can be reused and tested outside the notebook:

| File | Contents |
| :--- | :--- |
| [`automata/core.py`](automata/core.py) | States, alphabet, ε, validation types, and the node/edge graph model |
| [`automata/validation.py`](automata/validation.py) | `validate_dfa` / `validate_nfa`, reporting every problem in a definition |
| [`automata/dfa.py`](automata/dfa.py) | `DFA`: transition function and table, reachability, completion, graph export |
| [`automata/nfa.py`](automata/nfa.py) | `NFA`: multiple targets per symbol, ε-closure, `move`, table, graph export |
| [`automata/subset_construction.py`](automata/subset_construction.py) | `convert_nfa_to_dfa`: subset construction with a full step-by-step trace |
| [`automata/visualize.py`](automata/visualize.py) | Graph data $\rightarrow$ Graphviz DOT source |
| [`tests/`](tests) | Unit tests for all three algorithms |

---

## Usage

```python
from automata import EPSILON, NFA, convert_nfa_to_dfa

nfa = NFA(
    states=["s0", "s1", "s2"],
    alphabet=["a", "b", "c"],
    start_state="s0",
    final_states=["s2"],
    transitions={
        ("s0", "a"): {"s0"},
        ("s0", EPSILON): {"s1"},   # ε-transition
        ("s1", "b"): {"s1"},
        ("s1", EPSILON): {"s2"},
        ("s2", "c"): {"s2"},
    },
)

nfa.epsilon_closure(["s0"])        # {'s0', 's1', 's2'}
nfa.transition_table()             # per state, per symbol, with an ε column
nfa.to_graph()                     # nodes + directed edges, ε edges flagged

result = convert_nfa_to_dfa(nfa)
result.dfa.states                  # ('{s0,s1,s2}', '{s1,s2}', '{s2}')
result.dfa.transition_table()      # the converted transition table
result.state_map["{s1,s2}"]        # the NFA states behind a DFA state
result.trace_rows()                # move / ε-closure / target, step by step
result.graph()                     # graph data for the converted DFA
```

### Design notes

- ε is modelled as `None` in the transition dictionary (`EPSILON`), never as a character, so no printable symbol is reserved; `"ε"` is used for display.
- Definitions are validated on construction, and the validators report *every* problem instead of only the first one.
- A DFA may be partial; `is_complete()` and `complete()` make the difference explicit rather than silently adding trap states. In the conversion the empty subset is dropped by default and can be materialised with `convert_nfa_to_dfa(nfa, include_dead_state=True)`.
- `accepts()` on `DFA` and `NFA` exists to verify the algorithms against each other (an NFA and its converted DFA must accept the same language); it is not a user-facing string-testing feature.

---

## Installation & Requirements

Use Google Colab — open the notebook with the badge at its top and everything is already installed.

If running outside Google Colab, install the required dependency:

```bash
pip install graphviz
```

The `automata` package itself has **no dependencies**; Graphviz is only needed to draw the diagrams. Without it the notebook prints the DOT source instead.

Run the unit tests from the repository root:

```bash
pip install pytest
pytest
```
