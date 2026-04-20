#!/usr/bin/env node
import { serve } from "@hono/node-server";
import { config as loadEnv } from "dotenv";
import open from "open";
import { createApp } from "./server.js";

function readRequired(name: string): string {
  const v = process.env[name];
  if (!v) {
    console.error(`✘ Missing required env var: ${name}`);
    console.error(`  Copy .env.example to .env and fill in the values.`);
    process.exit(1);
  }
  return v;
}

async function main(): Promise<void> {
  loadEnv();

  const baseURL = readRequired("CMS_BASE_URL");
  const token = readRequired("CMS_TOKEN");
  const project = readRequired("CMS_PROJECT");
  const workspace = process.env.CMS_WORKSPACE ?? "";
  const port = Number(process.env.PORT ?? 5173);
  const sampleLimit = Number(process.env.SAMPLE_LIMIT ?? 20);

  const app = createApp({ baseURL, token, workspace, project, sampleLimit });

  const server = serve({ fetch: app.fetch, port }, (info) => {
    const url = `http://localhost:${info.port}`;
    console.log(`\n  Re:Earth CMS Model Visualizer`);
    console.log(`  ─────────────────────────────`);
    console.log(`  workspace : ${workspace || "(unset)"}`);
    console.log(`  project   : ${project}`);
    console.log(`  open      : ${url}\n`);
    if (!process.env.NO_OPEN) {
      open(url).catch(() => {
        // ignore — not all environments can auto-open
      });
    }
  });

  const shutdown = (): void => {
    server.close(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
