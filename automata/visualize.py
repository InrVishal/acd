"""Turn graph data into a Graphviz drawing.

The DOT source is built here, in pure Python, so it can be unit tested and
used without any dependency. ``render`` only wraps that source in a
``graphviz.Source`` object for notebooks, and is the single place where the
optional ``graphviz`` package is touched.
"""

from __future__ import annotations

from typing import List

from .core import AutomatonGraph

#: Name of the invisible node that carries the incoming start arrow.
START_MARKER = "__start__"


def _quote(value: str) -> str:
    return '"' + value.replace("\\", "\\\\").replace('"', '\\"') + '"'


def to_dot(graph: AutomatonGraph, rankdir: str = "LR") -> str:
    """Render graph data as Graphviz DOT source.

    Final states are drawn as double circles, the start state is marked by an
    arrow coming from an invisible node, and epsilon edges are dashed.
    """
    lines: List[str] = [f"digraph {graph.kind} {{", f"  rankdir={rankdir};"]
    lines.append(f'  {START_MARKER} [shape=none, label=""];')

    for node in graph.nodes:
        shape = "doublecircle" if node.is_final else "circle"
        lines.append(f"  {_quote(node.id)} [shape={shape}, label={_quote(node.label)}];")

    lines.append(f"  {START_MARKER} -> {_quote(graph.start_state)};")

    for edge in graph.edges:
        style = ", style=dashed" if edge.has_epsilon else ""
        lines.append(
            f"  {_quote(edge.source)} -> {_quote(edge.target)} "
            f"[label={_quote(edge.label)}{style}];"
        )

    lines.append("}")
    return "\n".join(lines)


def render(graph: AutomatonGraph, rankdir: str = "LR"):
    """Return a ``graphviz.Source`` that renders inline in a notebook.

    :raises ImportError: if the optional ``graphviz`` package is missing.
    """
    try:
        import graphviz  # type: ignore[import-not-found]
    except ImportError as error:  # pragma: no cover - depends on environment
        raise ImportError(
            "rendering needs the graphviz package: pip install graphviz "
            "(use to_dot() to get the DOT source without it)"
        ) from error
    return graphviz.Source(to_dot(graph, rankdir=rankdir))
