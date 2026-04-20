export function renderIndexHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Re:Earth CMS Model Visualizer</title>
<link rel="stylesheet" href="https://esm.sh/reactflow@11.11.4/dist/style.css" />
<style>${CSS}</style>
</head>
<body>
<div id="root"></div>
<script type="importmap">
{
  "imports": {
    "react": "https://esm.sh/react@18.3.1",
    "react-dom": "https://esm.sh/react-dom@18.3.1",
    "react-dom/client": "https://esm.sh/react-dom@18.3.1/client",
    "react/jsx-runtime": "https://esm.sh/react@18.3.1/jsx-runtime",
    "reactflow": "https://esm.sh/reactflow@11.11.4?deps=react@18.3.1,react-dom@18.3.1",
    "elkjs": "https://esm.sh/elkjs@0.9.3",
    "html-to-image": "https://esm.sh/html-to-image@1.11.13"
  }
}
</script>
<script type="module">${CLIENT_JS}</script>
</body>
</html>`;
}

const CSS = /* css */ `
  * { box-sizing: border-box; }
  html, body, #root { height: 100%; margin: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    color: #0f172a;
    background: #f8fafc;
  }
  .app { display: flex; flex-direction: column; height: 100%; }
  .toolbar {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 16px;
    border-bottom: 1px solid #e2e8f0;
    background: #fff;
    font-size: 13px;
    z-index: 10;
  }
  .toolbar h1 {
    font-size: 14px; font-weight: 600; margin: 0; letter-spacing: .2px;
  }
  .toolbar .meta { color: #64748b; }
  .toolbar .spacer { flex: 1; }
  .toolbar button {
    border: 1px solid #cbd5e1; background: #fff; padding: 4px 10px;
    border-radius: 6px; cursor: pointer; font-size: 13px;
  }
  .toolbar button:hover { background: #f1f5f9; }
  .toolbar button:disabled { opacity: .5; cursor: not-allowed; }
  .toolbar .select-label { color: #475569; display: inline-flex; align-items: center; gap: 6px; }
  .toolbar select {
    border: 1px solid #cbd5e1; background: #fff; padding: 3px 6px;
    border-radius: 6px; font-size: 13px;
  }
  .toolbar select:disabled { opacity: .5; }
  .flow { flex: 1; position: relative; }
  .status {
    position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
    font-size: 14px; color: #475569;
  }
  .status.error { color: #b91c1c; }
  .model-node {
    background: #fff;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    min-width: 220px;
    max-width: 320px;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
    font-size: 12px;
    overflow: hidden;
  }
  .model-node .hdr {
    padding: 8px 10px;
    background: linear-gradient(180deg, #1e293b, #0f172a);
    color: #f1f5f9;
  }
  .model-node .hdr .name { font-weight: 600; font-size: 13px; }
  .model-node .hdr .key { font-size: 11px; color: #94a3b8; font-family: ui-monospace, monospace; }
  .model-node .fields { padding: 4px 0; }
  .model-node .field {
    position: relative;
    display: flex; align-items: center; gap: 6px;
    padding: 4px 10px;
    border-top: 1px solid #f1f5f9;
  }
  .model-node .field:first-child { border-top: 0; }
  .model-node .react-flow__handle { min-width: 8px; min-height: 8px; }
  .model-node .field .fkey { flex: 1; font-family: ui-monospace, monospace; }
  .model-node .field .ftype {
    font-size: 10px;
    padding: 1px 6px;
    border-radius: 10px;
    background: #e2e8f0; color: #334155;
    text-transform: lowercase;
  }
  .model-node .field.ref .ftype { background: #dbeafe; color: #1d4ed8; }
  .model-node .field.group .ftype { background: #fef3c7; color: #b45309; }
  .model-node .field.ref .fkey::before,
  .model-node .field.group .fkey::before {
    content: "→ "; color: #64748b;
  }
  .model-node .field .req { color: #ef4444; font-weight: 600; }
  .legend {
    position: absolute; bottom: 12px; left: 12px;
    background: rgba(255,255,255,.95);
    border: 1px solid #e2e8f0; border-radius: 6px;
    padding: 8px 10px; font-size: 11px; color: #475569;
    display: flex; gap: 12px; align-items: center; z-index: 5;
  }
  .legend .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 4px; vertical-align: middle; }
  .legend .dot.resolved { background: #2563eb; }
  .legend .dot.unresolved { background: #94a3b8; }
`;

const CLIENT_JS = /* js */ `
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import ReactFlow, {
  Background, Controls, MiniMap, Handle, Position, MarkerType,
  applyNodeChanges,
} from "reactflow";
import ELK from "elkjs";
import { toPng } from "html-to-image";

const elk = new ELK();

const h = React.createElement;

function ModelNode({ data }) {
  const showFields = data.showFields;
  return h("div", { className: "model-node" + (showFields ? "" : " compact") },
    h(Handle, {
      type: "target",
      position: Position.Left,
      id: "__in",
      style: { top: showFields ? 20 : "50%", background: "#64748b" },
    }),
    h("div", { className: "hdr" },
      h("div", { className: "name" }, data.name),
      h("div", { className: "key" }, data.key)
    ),
    showFields ? h("div", { className: "fields" },
      data.fields.map((f) => {
        const isLink = f.type === "reference" || f.type === "group";
        return h("div", {
          key: f.id,
          className: ["field", f.type === "reference" ? "ref" : "", f.type === "group" ? "group" : ""].filter(Boolean).join(" "),
        },
          h("span", { className: "fkey" },
            f.key || f.name,
            f.required ? h("span", { className: "req", title: "required" }, " *") : null,
            f.multiple ? h("span", { title: "multiple" }, " []") : null,
          ),
          h("span", { className: "ftype" }, f.type),
          isLink ? h(Handle, {
            type: "source",
            position: Position.Right,
            id: f.id,
            style: {
              background: f.type === "reference" ? "#2563eb" : "#b45309",
              width: 8,
              height: 8,
              border: "1px solid #fff",
            },
          }) : null,
        );
      })
    ) : null,
    !showFields ? h(Handle, {
      type: "source",
      position: Position.Right,
      id: "__out",
      style: { background: "#64748b" },
    }) : null,
  );
}

const nodeTypes = { model: ModelNode };

function computeBounds(nodes) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of nodes) {
    const w = NODE_WIDTH;
    const h = nodeHeight(n);
    const x = n.position.x;
    const y = n.position.y;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x + w > maxX) maxX = x + w;
    if (y + h > maxY) maxY = y + h;
  }
  return { minX, minY, maxX, maxY };
}

async function downloadPng(nodes) {
  if (!nodes || nodes.length === 0) return;
  const viewport = document.querySelector(".react-flow__viewport");
  if (!viewport) return;
  const padding = 48;
  const labelSlack = 24;
  const { minX, minY, maxX, maxY } = computeBounds(nodes);
  const contentW = maxX - minX + labelSlack * 2;
  const contentH = maxY - minY + labelSlack * 2;
  const imgW = Math.ceil(contentW + padding * 2);
  const imgH = Math.ceil(contentH + padding * 2);
  const tx = padding + labelSlack - minX;
  const ty = padding + labelSlack - minY;

  const dataUrl = await toPng(viewport, {
    backgroundColor: "#f8fafc",
    width: imgW,
    height: imgH,
    pixelRatio: 2,
    style: {
      width: imgW + "px",
      height: imgH + "px",
      transform: "translate(" + tx + "px, " + ty + "px) scale(1)",
      transformOrigin: "0 0",
    },
    cacheBust: true,
  });
  const a = document.createElement("a");
  a.setAttribute("download", "reearth-cms-models-" + new Date().toISOString().slice(0, 10) + ".png");
  a.setAttribute("href", dataUrl);
  a.click();
}

const NODE_WIDTH = 260;

function nodeHeight(node) {
  if (!node.data.showFields) return 44;
  return 48 + Math.max(1, node.data.fields.length) * 26;
}

const LAYOUT_PRESETS = {
  force: {
    label: "Force (Fruchterman-Reingold)",
    options: {
      "elk.algorithm": "force",
      "elk.force.model": "FRUCHTERMAN_REINGOLD",
      "elk.force.iterations": "400",
      "elk.spacing.nodeNode": "40",
      "elk.aspectRatio": "1.6",
      "elk.separateConnectedComponents": "true",
      "elk.spacing.componentComponent": "60",
    },
  },
  forceEades: {
    label: "Force (Eades)",
    options: {
      "elk.algorithm": "force",
      "elk.force.model": "EADES",
      "elk.force.iterations": "400",
      "elk.spacing.nodeNode": "40",
      "elk.aspectRatio": "1.6",
      "elk.separateConnectedComponents": "true",
      "elk.spacing.componentComponent": "60",
    },
  },
  stress: {
    label: "Stress",
    options: {
      "elk.algorithm": "stress",
      "elk.stress.desiredEdgeLength": "300",
      "elk.stress.iterationLimit": "500",
      "elk.spacing.nodeNode": "40",
      "elk.aspectRatio": "1.6",
      "elk.separateConnectedComponents": "true",
      "elk.spacing.componentComponent": "60",
    },
  },
  layeredRight: {
    label: "Layered (horizontal)",
    options: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.aspectRatio": "2.0",
      "elk.layered.wrapping.strategy": "SINGLE_EDGE",
      "elk.layered.wrapping.cutting.strategy": "ARD",
      "elk.layered.spacing.nodeNodeBetweenLayers": "80",
      "elk.spacing.nodeNode": "30",
      "elk.separateConnectedComponents": "true",
      "elk.spacing.componentComponent": "80",
      "elk.edgeRouting": "POLYLINE",
    },
  },
  layeredDown: {
    label: "Layered (vertical)",
    options: {
      "elk.algorithm": "layered",
      "elk.direction": "DOWN",
      "elk.aspectRatio": "1.6",
      "elk.layered.wrapping.strategy": "MULTI_EDGE",
      "elk.layered.wrapping.cutting.strategy": "ARD",
      "elk.layered.spacing.nodeNodeBetweenLayers": "80",
      "elk.spacing.nodeNode": "30",
      "elk.separateConnectedComponents": "true",
      "elk.spacing.componentComponent": "80",
      "elk.edgeRouting": "POLYLINE",
    },
  },
  mrtree: {
    label: "Tree (mrtree)",
    options: {
      "elk.algorithm": "mrtree",
      "elk.spacing.nodeNode": "30",
      "elk.separateConnectedComponents": "true",
      "elk.spacing.componentComponent": "80",
    },
  },
  radial: {
    label: "Radial",
    options: {
      "elk.algorithm": "radial",
      "elk.spacing.nodeNode": "30",
      "elk.separateConnectedComponents": "true",
      "elk.spacing.componentComponent": "80",
    },
  },
  rectpacking: {
    label: "Rect packing (no edge routing)",
    options: {
      "elk.algorithm": "rectpacking",
      "elk.aspectRatio": "1.6",
      "elk.spacing.nodeNode": "30",
    },
  },
};

async function runElk(nodes, edges, presetKey) {
  const preset = LAYOUT_PRESETS[presetKey] || LAYOUT_PRESETS.force;
  const graph = {
    id: "root",
    layoutOptions: {
      ...preset.options,
      "elk.padding": "[top=20,left=20,bottom=20,right=20]",
    },
    children: nodes.map((n) => ({
      id: n.id,
      width: NODE_WIDTH,
      height: nodeHeight(n),
    })),
    edges: edges.map((e) => ({
      id: e.id,
      sources: [e.source],
      targets: [e.target],
    })),
  };
  const timeoutMs = 15000;
  const result = await Promise.race([
    elk.layout(graph),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error("ELK layout timed out after " + timeoutMs + "ms")), timeoutMs)
    ),
  ]);
  const byId = new Map(((result && result.children) || []).map((c) => [c.id, c]));
  return nodes.map((n) => {
    const c = byId.get(n.id);
    return c
      ? { ...n, position: { x: c.x ?? 0, y: c.y ?? 0 } }
      : n;
  });
}

async function layout(nodes, edges, presetKey) {
  try {
    return await runElk(nodes, edges, presetKey);
  } catch (err) {
    console.warn("[layout] '" + presetKey + "' failed, falling back to 'force':", err);
    if (presetKey === "force") {
      return nodes.map((n, i) => ({
        ...n,
        position: { x: (i % 10) * 280, y: Math.floor(i / 10) * 300 },
      }));
    }
    return runElk(nodes, edges, "force");
  }
}

async function toFlow(graph, showFields, layoutKey) {
  const nodes = graph.models.map((m) => ({
    id: m.id,
    type: "model",
    position: { x: 0, y: 0 },
    data: { key: m.key, name: m.name, fields: m.fields, showFields },
  }));

  let edges;
  if (showFields) {
    edges = graph.edges
      .filter((e) => e.resolved)
      .map((e) => ({
        id: e.id,
        source: e.sourceModelId,
        sourceHandle: e.sourceFieldId,
        target: e.targetModelId,
        targetHandle: "__in",
        animated: false,
        markerEnd: { type: MarkerType.ArrowClosed, color: "#2563eb" },
        style: { stroke: "#2563eb", strokeWidth: 1.5 },
      }));
  } else {
    const pairs = new Map();
    for (const e of graph.edges) {
      if (!e.resolved) continue;
      const a = e.sourceModelId, b = e.targetModelId;
      if (a === b) continue;
      const lo = a < b ? a : b;
      const hi = a < b ? b : a;
      const k = lo + "|" + hi;
      const ent = pairs.get(k) || { lo, hi, forward: false, backward: false };
      if (a === lo) ent.forward = true; else ent.backward = true;
      pairs.set(k, ent);
    }
    edges = [];
    for (const { lo, hi, forward, backward } of pairs.values()) {
      const bidirectional = forward && backward;
      const source = forward || bidirectional ? lo : hi;
      const target = forward || bidirectional ? hi : lo;
      const edge = {
        id: "collapsed:" + source + "->" + target + (bidirectional ? ":bi" : ""),
        source,
        sourceHandle: "__out",
        target,
        targetHandle: "__in",
        animated: false,
        markerEnd: { type: MarkerType.ArrowClosed, color: "#2563eb" },
        style: { stroke: "#2563eb", strokeWidth: 1.5 },
      };
      if (bidirectional) {
        edge.markerStart = { type: MarkerType.ArrowClosed, color: "#2563eb" };
      }
      edges.push(edge);
    }
  }

  return { nodes: await layout(nodes, edges, layoutKey), edges };
}

function App() {
  const [state, setState] = useState({ status: "loading" });
  const [nodes, setNodes] = useState([]);
  const [edges, setEdges] = useState([]);
  const [showFields, setShowFields] = useState(true);
  const [layoutKey, setLayoutKey] = useState("force");

  const onNodesChange = useCallback(
    (changes) => setNodes((ns) => applyNodeChanges(changes, ns)),
    []
  );

  const load = useCallback(async (refresh) => {
    setState((s) => ({ ...s, status: "loading" }));
    try {
      const res = await fetch("/api/graph" + (refresh ? "?refresh=1" : ""));
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || (res.status + " " + res.statusText));
      }
      const graph = await res.json();
      setState({ status: "ready", graph });
    } catch (err) {
      setState({ status: "error", message: err.message });
    }
  }, []);

  useEffect(() => { load(false); }, [load]);

  useEffect(() => {
    if (!state.graph) return;
    let cancelled = false;
    (async () => {
      const flow = await toFlow(state.graph, showFields, layoutKey);
      if (cancelled) return;
      setNodes(flow.nodes);
      setEdges(flow.edges);
    })();
    return () => { cancelled = true; };
  }, [state.graph, showFields, layoutKey]);

  const meta = state.graph && state.graph.meta;

  return h("div", { className: "app" },
    h("div", { className: "toolbar" },
      h("h1", null, "Re:Earth CMS Model Visualizer"),
      meta ? h("span", { className: "meta" },
        meta.modelCount + " models · " + meta.edgeCount + " refs" +
        (meta.unresolvedCount ? " · " + meta.unresolvedCount + " unresolved" : "")
      ) : null,
      h("div", { className: "spacer" }),
      h("label", { className: "select-label" },
        "Layout: ",
        h("select", {
          value: layoutKey,
          onChange: (ev) => setLayoutKey(ev.target.value),
          disabled: state.status !== "ready",
        },
          Object.entries(LAYOUT_PRESETS).map(([k, v]) =>
            h("option", { key: k, value: k }, v.label)
          )
        ),
      ),
      h("button", {
        onClick: () => setShowFields((v) => !v),
        disabled: state.status !== "ready",
        title: "Toggle field visibility",
      }, showFields ? "Hide fields" : "Show fields"),
      h("button", {
        onClick: () => downloadPng(nodes),
        disabled: state.status !== "ready",
        title: "Download the whole diagram as PNG",
      }, "Download PNG"),
      h("button", { onClick: () => load(true), disabled: state.status === "loading" },
        state.status === "loading" ? "Loading…" : "Refresh"
      ),
    ),
    h("div", { className: "flow" },
      state.status === "loading" ? h("div", { className: "status" }, "Fetching models…") : null,
      state.status === "error" ? h("div", { className: "status error" }, "Error: " + state.message) : null,
      state.status === "ready" ? h(ReactFlow, {
        nodes,
        edges,
        onNodesChange,
        nodeTypes,
        fitView: true,
        minZoom: 0.1,
        proOptions: { hideAttribution: true },
        nodesConnectable: false,
        edgesFocusable: false,
        elementsSelectable: true,
      },
        h(Background, { gap: 20, color: "#e2e8f0" }),
        h(Controls, null),
        h(MiniMap, { pannable: true, zoomable: true, style: { background: "#f8fafc" } }),
      ) : null,
      h("div", { className: "legend" },
        h("span", null, h("span", { className: "dot resolved" }), "resolved reference"),
        h("span", null, "sampled from items"),
      ),
    ),
  );
}

createRoot(document.getElementById("root")).render(h(App));
`;
