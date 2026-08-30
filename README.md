# ACD
# Automata Theory & Subset Construction in Python

A hands-on implementation and visualization of **Deterministic Finite Automata (DFA)**, **Non-Deterministic Finite Automata (NFA)** with **ε-transitions**, and the **Subset Construction Algorithm (NFA to DFA Conversion)** using Python and Graphviz.

---

##  Project Highlights

- **DFA Implementation:** Formal definition using 5-tuples (states, alphabet, transition function, start state, final states), validation of the definition, transition table and state diagram generation.
- **NFA Simulation:** Handles branching transitions where a state-symbol pair leads to multiple potential states or the empty set ($\emptyset$), plus **ε-transitions** and the **ε-closure** they induce.
- **NFA $\rightarrow$ DFA Conversion (Subset Construction):**
  - Explores reachable composite states starting from $\text{ε-closure}(\{q_0\})$ using a queue-based approach, so unreachable states are never generated.
  - Automatically identifies final accepting states containing any original NFA final state.
  - Prints a step-by-step trace of every `move` and `ε-closure`, so the conversion itself can be followed line by line.
  - Generates visual graphs and transition tables for the original and the converted machine.

---

## Notebook Structure

| Section | Description |
| :--- | :--- |
| **1. Basic DFA** | Defines a 3-state DFA, validates it, prints its transition table and generates its directed state graph. |
| **2. NFA** | Demonstrates set-valued transition mappings for non-deterministic behavior, then an ε-NFA with the ε-closure of each state. |
| **3. NFA to DFA Converter** | Implements the power-set / subset construction algorithm, prints the trace and the converted transition table, and renders both state machines. |

The notebook also ends with a check that the ε-NFA and the converted DFA accept exactly the same words, which is what makes the conversion verifiable rather than merely plausible.

---

## Installation & Requirements

Use Google Colab — open the notebook with the badge at its top and everything is already installed.

If running outside Google Colab, install the required dependency:

```bash
pip install graphviz
```

Graphviz is only needed to draw the diagrams; without it the notebook prints the DOT source of each graph instead.
