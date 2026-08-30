"""Unit tests for the NFA model, including epsilon transitions."""

import pytest

from automata import EPSILON, NFA, AutomatonValidationError

# Classic (a|b)* a b b NFA: non-deterministic on "a", self-loops on the start.
ABB = dict(
    states=["q0", "q1", "q2", "q3"],
    alphabet=["a", "b"],
    start_state="q0",
    final_states=["q3"],
    transitions={
        ("q0", "a"): {"q0", "q1"},
        ("q0", "b"): {"q0"},
        ("q1", "b"): {"q2"},
        ("q2", "b"): {"q3"},
    },
)

# Accepts a* b* c*, written with epsilon transitions between the three blocks.
EPSILON_CHAIN = dict(
    states=["s0", "s1", "s2"],
    alphabet=["a", "b", "c"],
    start_state="s0",
    final_states=["s2"],
    transitions={
        ("s0", "a"): {"s0"},
        ("s0", EPSILON): {"s1"},
        ("s1", "b"): {"s1"},
        ("s1", EPSILON): {"s2"},
        ("s2", "c"): {"s2"},
    },
)


def definition(**overrides):
    return {**ABB, **overrides}


class TestValidation:
    def test_accepts_non_deterministic_and_epsilon_transitions(self):
        assert NFA.validate(**ABB).valid
        assert NFA.validate(**EPSILON_CHAIN).valid

    def test_rejects_unknown_states_and_symbols(self):
        result = NFA.validate(
            **definition(
                transitions={
                    ("ghost", "a"): {"q0"},
                    ("q0", "z"): {"q1"},
                    ("q0", "a"): {"q1", "nowhere"},
                }
            )
        )
        assert sorted(result.codes) == sorted(
            ["UNKNOWN_TRANSITION_SOURCE", "UNKNOWN_TRANSITION_SYMBOL", "UNKNOWN_TRANSITION_TARGET"]
        )

    def test_rejects_an_unknown_start_state_and_final_states(self):
        result = NFA.validate(**definition(start_state="x", final_states=["q3", "y"]))
        assert result.codes == ["UNKNOWN_START_STATE", "UNKNOWN_FINAL_STATE"]

    def test_constructor_raises_on_an_invalid_definition(self):
        with pytest.raises(AutomatonValidationError):
            NFA(**definition(start_state="x"))

    def test_an_empty_target_set_is_allowed(self):
        nfa = NFA(**definition(transitions={**ABB["transitions"], ("q3", "a"): set()}))
        assert nfa.transitions_from("q3", "a") == ()


class TestTransitionRelation:
    def setup_method(self):
        self.nfa = NFA(**ABB)

    def test_returns_every_target_of_a_state_and_symbol(self):
        assert self.nfa.transitions_from("q0", "a") == ("q0", "q1")
        assert self.nfa.transitions_from("q0", "b") == ("q0",)
        assert self.nfa.transitions_from("q3", "a") == ()
        assert self.nfa.transitions_from("unknown", "a") == ()

    def test_accepts_a_bare_string_as_a_single_target(self):
        nfa = NFA(**definition(transitions={("q0", "a"): "q1", ("q1", "b"): {"q2"}}))
        assert nfa.transitions_from("q0", "a") == ("q1",)

    def test_builds_a_table_with_an_epsilon_column(self):
        assert self.nfa.transition_table() == {
            "q0": {"a": ["q0", "q1"], "b": ["q0"], "ε": []},
            "q1": {"a": [], "b": ["q2"], "ε": []},
            "q2": {"a": [], "b": ["q3"], "ε": []},
            "q3": {"a": [], "b": [], "ε": []},
        }

    def test_move_applies_no_closure(self):
        assert self.nfa.order_states(self.nfa.move(["q0"], "a")) == ["q0", "q1"]
        assert self.nfa.order_states(self.nfa.move(["q0", "q1"], "b")) == ["q0", "q2"]
        assert self.nfa.move(["q3"], "b") == set()

    def test_simulates_words_over_the_set_of_current_states(self):
        assert self.nfa.accepts("abb")
        assert self.nfa.accepts("ababb")
        assert not self.nfa.accepts("ab")
        assert not self.nfa.accepts("")

    def test_reports_that_it_has_no_epsilon_transitions(self):
        assert not self.nfa.has_epsilon_transitions()


class TestEpsilonClosure:
    def setup_method(self):
        self.nfa = NFA(**EPSILON_CHAIN)

    def test_follows_chains_of_epsilon_transitions(self):
        assert self.nfa.order_states(self.nfa.epsilon_closure(["s0"])) == ["s0", "s1", "s2"]
        assert self.nfa.order_states(self.nfa.epsilon_closure(["s1"])) == ["s1", "s2"]
        assert self.nfa.order_states(self.nfa.epsilon_closure(["s2"])) == ["s2"]

    def test_always_contains_the_states_it_started_from(self):
        assert self.nfa.order_states(self.nfa.epsilon_closure(["s2", "s1"])) == ["s1", "s2"]
        assert self.nfa.epsilon_closure([]) == set()

    def test_ignores_states_outside_the_automaton(self):
        assert self.nfa.epsilon_closure(["nope"]) == set()

    def test_terminates_on_a_cycle_of_epsilon_transitions(self):
        cyclic = NFA(
            states=["a", "b", "c"],
            alphabet=["x"],
            start_state="a",
            final_states=["c"],
            transitions={
                ("a", EPSILON): {"b"},
                ("b", EPSILON): {"c"},
                ("c", EPSILON): {"a"},
            },
        )
        assert cyclic.order_states(cyclic.epsilon_closure(["b"])) == ["a", "b", "c"]
        assert cyclic.accepts("")

    def test_handles_an_epsilon_self_loop(self):
        self_loop = NFA(
            states=["q0"],
            alphabet=["a"],
            start_state="q0",
            final_states=["q0"],
            transitions={("q0", EPSILON): {"q0"}, ("q0", "a"): {"q0"}},
        )
        assert self_loop.epsilon_closure(["q0"]) == {"q0"}
        assert self_loop.accepts("aa")

    def test_initial_states_are_the_closure_of_the_start_state(self):
        assert self.nfa.order_states(self.nfa.initial_states()) == ["s0", "s1", "s2"]

    def test_step_applies_the_closure_before_and_after_move(self):
        assert self.nfa.order_states(self.nfa.step(["s0"], "b")) == ["s1", "s2"]
        assert self.nfa.order_states(self.nfa.step(["s0"], "c")) == ["s2"]
        assert self.nfa.step(["s2"], "a") == set()

    def test_accepts_words_spanning_the_epsilon_transitions(self):
        assert self.nfa.has_epsilon_transitions()
        assert self.nfa.accepts("")
        assert self.nfa.accepts("aabc")
        assert self.nfa.accepts("c")
        assert not self.nfa.accepts("ba")

    def test_shows_the_epsilon_column_in_the_table(self):
        assert self.nfa.transition_table()["s0"] == {"a": ["s0"], "b": [], "c": [], "ε": ["s1"]}


class TestReachabilityAndFinalStates:
    def setup_method(self):
        self.nfa = NFA(
            states=["q0", "q1", "q2", "island"],
            alphabet=["a"],
            start_state="q0",
            final_states=["q1", "q2"],
            transitions={("q0", "a"): {"q1", "q2"}, ("island", "a"): {"q0"}},
        )

    def test_keeps_every_final_state_in_declaration_order(self):
        assert self.nfa.final_states == ("q1", "q2")
        assert self.nfa.contains_final_state(["q0", "q2"])
        assert not self.nfa.contains_final_state(["q0", "island"])

    def test_reports_states_no_input_can_reach(self):
        assert self.nfa.reachable_states() == ["q0", "q1", "q2"]
        assert self.nfa.unreachable_states() == ["island"]


class TestGraphData:
    def test_emits_one_edge_per_target(self):
        graph = NFA(**ABB).to_graph()
        assert graph.kind == "NFA"
        assert [(n.id, n.is_start, n.is_final) for n in graph.nodes] == [
            ("q0", True, False),
            ("q1", False, False),
            ("q2", False, False),
            ("q3", False, True),
        ]
        assert [(e.id, e.label, e.is_self_loop) for e in graph.edges] == [
            ("q0->q0", "a, b", True),
            ("q0->q1", "a", False),
            ("q1->q2", "b", False),
            ("q2->q3", "b", False),
        ]
        assert not any(edge.has_epsilon for edge in graph.edges)

    def test_labels_and_flags_epsilon_edges(self):
        graph = NFA(**EPSILON_CHAIN).to_graph()
        epsilon_edges = [e for e in graph.edges if e.has_epsilon]
        assert [(e.source, e.target, e.label) for e in epsilon_edges] == [
            ("s0", "s1", "ε"),
            ("s1", "s2", "ε"),
        ]
        assert [e.id for e in graph.edges if e.is_self_loop] == [
            "s0->s0",
            "s1->s1",
            "s2->s2",
        ]

    def test_round_trips_through_its_definition(self):
        nfa = NFA(**EPSILON_CHAIN)
        data = nfa.to_dict()
        transitions = {}
        for entry in data["transitions"]:
            symbol = EPSILON if entry["isEpsilon"] else entry["symbol"]
            transitions[(entry["from"], symbol)] = entry["to"]
        rebuilt = NFA(
            states=data["states"],
            alphabet=data["alphabet"],
            start_state=data["startState"],
            final_states=data["finalStates"],
            transitions=transitions,
        )
        assert rebuilt.to_dict() == data
        assert rebuilt.transition_table() == nfa.transition_table()
