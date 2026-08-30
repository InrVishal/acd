"""Unit tests for the NFA to DFA subset construction."""

from itertools import product

from automata import (
    DEAD_STATE_LABEL,
    EPSILON,
    NFA,
    convert_nfa_to_dfa,
    format_state_set,
)


def words(alphabet, max_length=5):
    """Every word over the alphabet up to ``max_length``, shortest first."""
    for length in range(max_length + 1):
        for word in product(alphabet, repeat=length):
            yield list(word)


def assert_same_language(nfa, dfa, max_length=5):
    """The converted DFA must accept exactly the language of the source NFA."""
    for word in words(nfa.alphabet, max_length):
        assert dfa.accepts(word) == nfa.accepts(word), f"disagreement on {''.join(word)!r}"


# Classic (a|b)* a b b NFA.
ABB = NFA(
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

# Thompson construction of (a|b)* a b b: epsilon transitions everywhere.
THOMPSON = NFA(
    states=[str(i) for i in range(11)],
    alphabet=["a", "b"],
    start_state="0",
    final_states=["10"],
    transitions={
        ("0", EPSILON): {"1", "7"},
        ("1", EPSILON): {"2", "4"},
        ("2", "a"): {"3"},
        ("3", EPSILON): {"6"},
        ("4", "b"): {"5"},
        ("5", EPSILON): {"6"},
        ("6", EPSILON): {"1", "7"},
        ("7", "a"): {"8"},
        ("8", "b"): {"9"},
        ("9", "b"): {"10"},
    },
)


class TestFormatStateSet:
    def test_renders_a_subset_as_a_braced_list(self):
        assert format_state_set(["q0", "q1"]) == "{q0,q1}"
        assert format_state_set(["q0"]) == "{q0}"

    def test_renders_the_empty_subset_with_the_dead_state_label(self):
        assert format_state_set([]) == DEAD_STATE_LABEL
        assert format_state_set([], "DEAD") == "DEAD"


class TestWithoutEpsilonTransitions:
    def setup_method(self):
        self.result = convert_nfa_to_dfa(ABB)

    def test_generates_dfa_states_as_sets_of_nfa_states(self):
        assert self.result.dfa.states == ("{q0}", "{q0,q1}", "{q0,q2}", "{q0,q3}")
        assert self.result.state_map == {
            "{q0}": ("q0",),
            "{q0,q1}": ("q0", "q1"),
            "{q0,q2}": ("q0", "q2"),
            "{q0,q3}": ("q0", "q3"),
        }

    def test_starts_from_the_closure_of_the_nfa_start_state(self):
        assert self.result.initial_closure == ("q0",)
        assert self.result.dfa.start_state == "{q0}"

    def test_marks_subsets_containing_an_nfa_final_state(self):
        assert self.result.dfa.final_states == ("{q0,q3}",)

    def test_produces_the_complete_transition_table(self):
        assert self.result.dfa.transition_table() == {
            "{q0}": {"a": "{q0,q1}", "b": "{q0}"},
            "{q0,q1}": {"a": "{q0,q1}", "b": "{q0,q2}"},
            "{q0,q2}": {"a": "{q0,q1}", "b": "{q0,q3}"},
            "{q0,q3}": {"a": "{q0,q1}", "b": "{q0}"},
        }
        assert self.result.dfa.is_complete()

    def test_accepts_the_same_language_as_the_nfa(self):
        assert_same_language(ABB, self.result.dfa)
        assert self.result.dfa.accepts("abb")
        assert self.result.dfa.accepts("baabb")
        assert not self.result.dfa.accepts("ab")

    def test_records_one_step_per_subset(self):
        assert [step.dfa_state for step in self.result.steps] == list(self.result.dfa.states)

        first = self.result.steps[0]
        assert (first.order, first.is_start, first.is_final) == (0, True, False)
        assert first.nfa_states == ("q0",)
        assert [
            (m.symbol, m.move_result, m.closure, m.target, m.discovered_new_state)
            for m in first.moves
        ] == [
            ("a", ("q0", "q1"), ("q0", "q1"), "{q0,q1}", True),
            ("b", ("q0",), ("q0",), "{q0}", False),
        ]

        second = self.result.steps[1]
        assert second.order == 1
        assert not second.is_start
        assert [m.target for m in second.moves] == ["{q0,q1}", "{q0,q2}"]
        assert [m.discovered_new_state for m in second.moves] == [False, True]

        final_step = next(s for s in self.result.steps if s.dfa_state == "{q0,q3}")
        assert final_step.is_final

    def test_flattens_the_trace_into_printable_rows(self):
        rows = self.result.trace_rows()
        assert len(rows) == 8
        assert rows[0] == {
            "step": "0",
            "subset": "{q0}",
            "symbol": "a",
            "move": "{q0,q1}",
            "closure": "{q0,q1}",
            "target": "{q0,q1}",
            "new": "yes",
        }

    def test_needs_no_dead_state_when_the_function_is_total(self):
        assert self.result.dead_state is None
        assert self.result.unreachable_nfa_states == ()
        assert self.result.alphabet == ("a", "b")


class TestWithEpsilonTransitions:
    def setup_method(self):
        self.result = convert_nfa_to_dfa(THOMPSON)

    def test_uses_the_closure_of_the_start_state_as_the_first_subset(self):
        assert self.result.initial_closure == ("0", "1", "2", "4", "7")
        assert self.result.dfa.start_state == "{0,1,2,4,7}"

    def test_finds_the_five_subsets_of_the_textbook_conversion(self):
        assert self.result.dfa.states == (
            "{0,1,2,4,7}",
            "{1,2,3,4,6,7,8}",
            "{1,2,4,5,6,7}",
            "{1,2,4,5,6,7,9}",
            "{1,2,4,5,6,7,10}",
        )
        assert self.result.dfa.final_states == ("{1,2,4,5,6,7,10}",)

    def test_builds_the_textbook_transition_table(self):
        assert self.result.dfa.transition_table() == {
            "{0,1,2,4,7}": {"a": "{1,2,3,4,6,7,8}", "b": "{1,2,4,5,6,7}"},
            "{1,2,3,4,6,7,8}": {"a": "{1,2,3,4,6,7,8}", "b": "{1,2,4,5,6,7,9}"},
            "{1,2,4,5,6,7}": {"a": "{1,2,3,4,6,7,8}", "b": "{1,2,4,5,6,7}"},
            "{1,2,4,5,6,7,9}": {"a": "{1,2,3,4,6,7,8}", "b": "{1,2,4,5,6,7,10}"},
            "{1,2,4,5,6,7,10}": {"a": "{1,2,3,4,6,7,8}", "b": "{1,2,4,5,6,7}"},
        }

    def test_keeps_move_and_its_closure_apart_in_the_trace(self):
        on_a = next(m for m in self.result.steps[0].moves if m.symbol == "a")
        assert on_a.move_result == ("3", "8")
        assert on_a.closure == ("1", "2", "3", "4", "6", "7", "8")
        assert on_a.target == "{1,2,3,4,6,7,8}"
        assert on_a.discovered_new_state

    def test_accepts_the_same_language_as_the_nfa(self):
        assert_same_language(THOMPSON, self.result.dfa)


class TestEdgeCases:
    def test_omits_the_dead_state_by_default_and_adds_it_on_request(self):
        nfa = NFA(
            states=["p", "q"],
            alphabet=["a", "b"],
            start_state="p",
            final_states=["q"],
            transitions={("p", "a"): {"q"}},
        )

        partial = convert_nfa_to_dfa(nfa)
        assert partial.dfa.states == ("{p}", "{q}")
        assert partial.dead_state is None
        assert not partial.dfa.is_complete()
        assert partial.dfa.transition("{p}", "b") is None
        dropped = next(m for m in partial.steps[0].moves if m.symbol == "b")
        assert (dropped.move_result, dropped.closure, dropped.target) == ((), (), None)

        total = convert_nfa_to_dfa(nfa, include_dead_state=True)
        assert total.dfa.states == ("{p}", "{q}", DEAD_STATE_LABEL)
        assert total.dead_state == DEAD_STATE_LABEL
        assert total.dfa.is_complete()
        assert not total.dfa.is_final_state(DEAD_STATE_LABEL)
        assert total.dfa.transition(DEAD_STATE_LABEL, "a") == DEAD_STATE_LABEL
        assert_same_language(nfa, total.dfa)
        assert_same_language(nfa, partial.dfa)

    def test_honours_a_custom_dead_state_label(self):
        nfa = NFA(states=["p"], alphabet=["a"], start_state="p", final_states=["p"], transitions={})
        result = convert_nfa_to_dfa(nfa, include_dead_state=True, dead_state_label="DEAD")
        assert result.dfa.states == ("{p}", "DEAD")
        assert result.dead_state == "DEAD"

    def test_never_generates_an_unreachable_dfa_state(self):
        nfa = NFA(
            states=["q0", "q1", "island"],
            alphabet=["a"],
            start_state="q0",
            final_states=["q1", "island"],
            transitions={("q0", "a"): {"q1"}, ("island", "a"): {"island"}},
        )
        result = convert_nfa_to_dfa(nfa)
        assert result.dfa.states == ("{q0}", "{q1}")
        assert result.dfa.unreachable_states() == []
        assert result.unreachable_nfa_states == ("island",)
        assert all("island" not in subset for subset in result.state_map.values())

    def test_keeps_subsets_containing_any_of_several_final_states(self):
        nfa = NFA(
            states=["s", "even", "odd"],
            alphabet=["a"],
            start_state="s",
            final_states=["even", "odd"],
            transitions={
                ("s", EPSILON): {"even", "odd"},
                ("even", "a"): {"odd"},
                ("odd", "a"): {"even"},
            },
        )
        result = convert_nfa_to_dfa(nfa)
        assert result.dfa.states == ("{s,even,odd}", "{even,odd}")
        assert result.dfa.final_states == ("{s,even,odd}", "{even,odd}")
        assert_same_language(nfa, result.dfa)

    def test_handles_a_start_state_that_is_also_final(self):
        nfa = NFA(
            states=["q0"],
            alphabet=["a"],
            start_state="q0",
            final_states=["q0"],
            transitions={("q0", "a"): {"q0"}},
        )
        result = convert_nfa_to_dfa(nfa)
        assert result.dfa.states == ("{q0}",)
        assert result.dfa.final_states == ("{q0}",)
        assert result.dfa.transition("{q0}", "a") == "{q0}"
        assert len(result.steps) == 1
        assert result.steps[0].is_start and result.steps[0].is_final

    def test_handles_an_nfa_that_accepts_nothing(self):
        nfa = NFA(
            states=["q0", "q1"],
            alphabet=["a"],
            start_state="q0",
            final_states=["q1"],
            transitions={("q0", "a"): {"q0"}},
        )
        result = convert_nfa_to_dfa(nfa)
        assert result.dfa.states == ("{q0}",)
        assert result.dfa.final_states == ()
        assert not result.dfa.accepts("")
        assert not result.dfa.accepts("aa")

    def test_handles_an_empty_alphabet_driven_only_by_epsilon(self):
        nfa = NFA(
            states=["q0", "q1"],
            alphabet=[],
            start_state="q0",
            final_states=["q1"],
            transitions={("q0", EPSILON): {"q1"}},
        )
        result = convert_nfa_to_dfa(nfa)
        assert result.dfa.states == ("{q0,q1}",)
        assert result.dfa.final_states == ("{q0,q1}",)
        assert result.dfa.transitions == {}
        assert result.steps[0].moves == ()
        assert result.dfa.accepts("")

    def test_collapses_an_epsilon_cycle_into_one_dfa_state(self):
        nfa = NFA(
            states=["a", "b", "c"],
            alphabet=["x"],
            start_state="a",
            final_states=["c"],
            transitions={
                ("a", EPSILON): {"b"},
                ("b", EPSILON): {"c"},
                ("c", EPSILON): {"a"},
                ("b", "x"): {"b"},
            },
        )
        result = convert_nfa_to_dfa(nfa)
        assert result.dfa.states == ("{a,b,c}",)
        assert result.dfa.transition("{a,b,c}", "x") == "{a,b,c}"
        assert_same_language(nfa, result.dfa)


class TestConvertedGraph:
    def setup_method(self):
        self.result = convert_nfa_to_dfa(ABB)
        self.graph = self.result.graph()

    def test_names_every_node_after_its_subset(self):
        assert self.graph.kind == "DFA"
        assert [n.id for n in self.graph.nodes] == list(self.result.dfa.states)
        assert [n.id for n in self.graph.nodes if n.is_start] == ["{q0}"]
        assert [n.id for n in self.graph.nodes if n.is_final] == ["{q0,q3}"]

    def test_carries_directed_edges_including_self_loops(self):
        assert [(e.source, e.target, e.label, e.is_self_loop) for e in self.graph.edges] == [
            ("{q0}", "{q0,q1}", "a", False),
            ("{q0}", "{q0}", "b", True),
            ("{q0,q1}", "{q0,q1}", "a", True),
            ("{q0,q1}", "{q0,q2}", "b", False),
            ("{q0,q2}", "{q0,q1}", "a", False),
            ("{q0,q2}", "{q0,q3}", "b", False),
            ("{q0,q3}", "{q0,q1}", "a", False),
            ("{q0,q3}", "{q0}", "b", False),
        ]
        assert not any(edge.has_epsilon for edge in self.graph.edges)
