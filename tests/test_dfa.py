"""Unit tests for the DFA model."""

import pytest

from automata import DFA, AutomatonValidationError

# Accepts binary strings with an even number of zeros. Has self-loops on "1".
EVEN_ZEROS = dict(
    states=["even", "odd"],
    alphabet=["0", "1"],
    start_state="even",
    final_states=["even"],
    transitions={
        ("even", "0"): "odd",
        ("even", "1"): "even",
        ("odd", "0"): "even",
        ("odd", "1"): "odd",
    },
)

# Two accepting states, a partial transition function and an unreachable state.
WITH_UNREACHABLE = dict(
    states=["q0", "q1", "q2", "orphan"],
    alphabet=["a", "b"],
    start_state="q0",
    final_states=["q1", "q2"],
    transitions={
        ("q0", "a"): "q1",
        ("q0", "b"): "q2",
        ("q1", "a"): "q1",
        ("orphan", "a"): "q0",
    },
)


def definition(**overrides):
    return {**EVEN_ZEROS, **overrides}


class TestValidation:
    def test_accepts_a_well_formed_definition(self):
        result = DFA.validate(**EVEN_ZEROS)
        assert result.valid
        assert result.errors == ()

    def test_rejects_an_undeclared_start_state(self):
        assert DFA.validate(**definition(start_state="nope")).codes == ["UNKNOWN_START_STATE"]

    def test_rejects_undeclared_final_states(self):
        result = DFA.validate(**definition(final_states=["even", "ghost"]))
        assert result.codes == ["UNKNOWN_FINAL_STATE"]

    def test_rejects_a_set_of_targets(self):
        transitions = dict(EVEN_ZEROS["transitions"])
        transitions[("even", "0")] = {"even", "odd"}
        assert DFA.validate(**definition(transitions=transitions)).codes == [
            "NONDETERMINISTIC_TRANSITION"
        ]

    def test_rejects_an_epsilon_transition(self):
        transitions = dict(EVEN_ZEROS["transitions"])
        transitions[("even", None)] = "odd"
        assert DFA.validate(**definition(transitions=transitions)).codes == [
            "EPSILON_TRANSITION_IN_DFA"
        ]

    def test_rejects_the_epsilon_label_in_the_alphabet(self):
        assert DFA.validate(**definition(alphabet=["0", "1", "ε"])).codes == ["EPSILON_IN_ALPHABET"]

    def test_reports_every_problem_at_once(self):
        result = DFA.validate(
            states=["q0", "q0"],
            alphabet=["a", "a"],
            start_state="q0",
            final_states=[],
            transitions={("q9", "a"): "q8", ("q0", "z"): "q0"},
        )
        assert sorted(result.codes) == sorted(
            [
                "DUPLICATE_STATE",
                "DUPLICATE_SYMBOL",
                "UNKNOWN_TRANSITION_SOURCE",
                "UNKNOWN_TRANSITION_TARGET",
                "UNKNOWN_TRANSITION_SYMBOL",
            ]
        )

    def test_rejects_an_empty_state_set(self):
        result = DFA.validate(
            states=[], alphabet=["a"], start_state="", final_states=[], transitions={}
        )
        assert result.codes == ["EMPTY_STATE_SET", "MISSING_START_STATE"]

    def test_constructor_raises_with_every_issue(self):
        with pytest.raises(AutomatonValidationError) as info:
            DFA(**definition(start_state="nope", final_states=["ghost"]))
        assert info.value.errors[0].code == "UNKNOWN_START_STATE"
        assert info.value.errors[1].code == "UNKNOWN_FINAL_STATE"
        assert "Invalid DFA definition" in str(info.value)


class TestTransitionFunction:
    def setup_method(self):
        self.dfa = DFA(**EVEN_ZEROS)
        self.partial = DFA(**WITH_UNREACHABLE)

    def test_exposes_the_five_tuple(self):
        assert self.dfa.states == ("even", "odd")
        assert self.dfa.alphabet == ("0", "1")
        assert self.dfa.start_state == "even"
        assert self.dfa.final_states == ("even",)
        assert self.dfa.is_final_state("even")
        assert not self.dfa.is_final_state("odd")

    def test_resolves_transitions_including_self_loops(self):
        assert self.dfa.transition("even", "0") == "odd"
        assert self.dfa.transition("even", "1") == "even"
        assert self.dfa.transition("odd", "0") == "even"
        assert self.dfa.transition("odd", "1") == "odd"

    def test_returns_none_for_an_undefined_transition(self):
        assert self.partial.transition("q1", "b") is None
        assert self.partial.transition("nowhere", "a") is None

    def test_builds_the_transition_table(self):
        assert self.dfa.transition_table() == {
            "even": {"0": "odd", "1": "even"},
            "odd": {"0": "even", "1": "odd"},
        }
        assert self.partial.transition_table() == {
            "q0": {"a": "q1", "b": "q2"},
            "q1": {"a": "q1", "b": None},
            "q2": {"a": None, "b": None},
            "orphan": {"a": "q0", "b": None},
        }

    def test_knows_whether_the_function_is_total(self):
        assert self.dfa.is_complete()
        assert not self.partial.is_complete()

    def test_completes_a_partial_machine_with_a_trap_state(self):
        completed = self.partial.complete()
        assert completed.is_complete()
        assert "TRAP" in completed.states
        assert not completed.is_final_state("TRAP")
        assert completed.transition("q1", "b") == "TRAP"
        assert completed.transition("TRAP", "a") == "TRAP"
        assert completed.accepts("aa")
        assert not completed.accepts("aba")

    def test_completing_a_total_machine_is_a_no_op(self):
        assert self.dfa.complete() is self.dfa

    def test_renames_the_trap_state_on_a_collision(self):
        collide = DFA(
            states=["q0", "TRAP"],
            alphabet=["a"],
            start_state="q0",
            final_states=["q0"],
            transitions={("q0", "a"): "TRAP"},
        )
        completed = collide.complete()
        assert "TRAP_" in completed.states
        assert completed.is_complete()

    def test_simulates_words(self):
        assert self.dfa.accepts("")
        assert not self.dfa.accepts("0")
        assert self.dfa.accepts("00")
        assert self.dfa.accepts("111")
        assert self.dfa.accepts("010")
        assert not self.dfa.accepts("x")


class TestReachability:
    def setup_method(self):
        self.dfa = DFA(**WITH_UNREACHABLE)

    def test_lists_reachable_states_breadth_first(self):
        assert self.dfa.reachable_states() == ["q0", "q1", "q2"]

    def test_reports_unreachable_states(self):
        assert self.dfa.unreachable_states() == ["orphan"]

    def test_removes_unreachable_states_and_their_transitions(self):
        trimmed = self.dfa.remove_unreachable_states()
        assert trimmed.states == ("q0", "q1", "q2")
        assert trimmed.final_states == ("q1", "q2")
        assert all(source != "orphan" for source, _ in trimmed.transitions)
        assert trimmed.unreachable_states() == []


class TestGraphData:
    def test_marks_start_and_final_states(self):
        graph = DFA(**EVEN_ZEROS).to_graph()
        assert graph.kind == "DFA"
        assert [(n.id, n.is_start, n.is_final) for n in graph.nodes] == [
            ("even", True, True),
            ("odd", False, False),
        ]
        assert graph.start_state == "even"
        assert graph.final_states == ("even",)

    def test_flags_self_loops_and_merges_parallel_symbols(self):
        graph = DFA(
            states=["q0", "q1"],
            alphabet=["a", "b", "c"],
            start_state="q0",
            final_states=["q1"],
            transitions={
                ("q0", "a"): "q1",
                ("q0", "b"): "q1",
                ("q0", "c"): "q0",
                ("q1", "a"): "q1",
            },
        ).to_graph()

        assert [(e.id, e.label, e.is_self_loop, e.has_epsilon) for e in graph.edges] == [
            ("q0->q1", "a, b", False, False),
            ("q0->q0", "c", True, False),
            ("q1->q1", "a", True, False),
        ]

    def test_supports_custom_node_labels(self):
        graph = DFA(**EVEN_ZEROS).to_graph(node_label=str.upper)
        assert [node.label for node in graph.nodes] == ["EVEN", "ODD"]

    def test_round_trips_through_its_definition(self):
        dfa = DFA(**EVEN_ZEROS)
        data = dfa.to_dict()
        rebuilt = DFA(
            states=data["states"],
            alphabet=data["alphabet"],
            start_state=data["startState"],
            final_states=data["finalStates"],
            transitions={(t["from"], t["symbol"]): t["to"] for t in data["transitions"]},
        )
        assert rebuilt.to_dict() == data
        assert rebuilt.transition_table() == dfa.transition_table()
