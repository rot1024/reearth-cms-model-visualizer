import { Hono } from "hono";
import { CMS } from "@reearth/cms-api";
import { buildGraph, type Graph } from "./graph.js";
import { renderIndexHtml } from "./html.js";

export interface ServerConfig {
  baseURL: string;
  token: string;
  workspace?: string;
  project: string;
  sampleLimit: number;
}

export function createApp(config: ServerConfig): Hono {
  const cms = new CMS({
    baseURL: config.baseURL,
    token: config.token,
    workspace: config.workspace,
    project: config.project,
  });

  let cache: { graph: Graph; at: number } | null = null;

  const app = new Hono();

  app.get("/", (c) => c.html(renderIndexHtml()));

  app.get("/api/graph", async (c) => {
    const force = c.req.query("refresh") === "1";
    const maxAgeMs = 30_000;
    if (!force && cache && Date.now() - cache.at < maxAgeMs) {
      return c.json(cache.graph);
    }
    try {
      const graph = await buildGraph(cms, {
        project: config.project,
        sampleLimit: config.sampleLimit,
        onProgress: (stage, detail) => {
          console.log(`[graph] ${stage}${detail ? ": " + detail : ""}`);
        },
      });
      cache = { graph, at: Date.now() };
      return c.json(graph);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[graph] build failed:", message);
      return c.json({ error: message }, 500);
    }
  });

  app.get("/healthz", (c) => c.text("ok"));

  return app;
}
