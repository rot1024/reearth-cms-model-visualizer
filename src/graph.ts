import type { CMS, Model, Item, Field } from "@reearth/cms-api";

export interface FieldNode {
  id: string;
  key: string;
  name: string;
  type: string;
  required: boolean;
  multiple: boolean;
}

export interface ModelNode {
  id: string;
  key: string;
  name: string;
  description?: string;
  fields: FieldNode[];
}

export interface ReferenceEdge {
  id: string;
  sourceModelId: string;
  sourceFieldId: string;
  sourceFieldKey: string;
  targetModelId: string;
  resolved: true;
}

export interface UnresolvedEdge {
  id: string;
  sourceModelId: string;
  sourceFieldId: string;
  sourceFieldKey: string;
  fieldType: "reference" | "group";
  resolved: false;
  reason: string;
}

export type GraphEdge = ReferenceEdge | UnresolvedEdge;

export interface Graph {
  models: ModelNode[];
  edges: GraphEdge[];
  meta: {
    fetchedAt: string;
    sampleLimit: number;
    modelCount: number;
    edgeCount: number;
    unresolvedCount: number;
  };
}

type SchemaFieldLike = {
  id: string;
  key: string;
  type: string;
  name: string;
  multiple?: boolean;
  required?: boolean;
};

function schemaFieldsOf(model: Model): SchemaFieldLike[] {
  const raw = (model.schema?.fields ?? []) as unknown[];
  return raw.flatMap((f) => {
    if (!f || typeof f !== "object") return [];
    const o = f as Record<string, unknown>;
    if (typeof o.id !== "string" || typeof o.type !== "string") return [];
    return [{
      id: o.id,
      key: typeof o.key === "string" ? o.key : "",
      type: o.type,
      name: typeof o.name === "string" ? o.name : (typeof o.key === "string" ? o.key : ""),
      multiple: Boolean(o.multiple),
      required: Boolean(o.required),
    }];
  });
}

function fieldValueAsIds(value: unknown): string[] {
  if (value == null) return [];
  if (Array.isArray(value)) {
    return value.filter((v): v is string => typeof v === "string" && v.length > 0);
  }
  if (typeof value === "string" && value.length > 0) return [value];
  return [];
}

function collectReferencedItemsById(item: Item): Map<string, { modelId: string }> {
  const byId = new Map<string, { modelId: string }>();
  const walk = (it: Item | undefined): void => {
    if (!it) return;
    const refs = (it as { referencedItems?: Item[] }).referencedItems;
    if (!refs) return;
    for (const r of refs) {
      if (r?.id && r.modelId) byId.set(r.id, { modelId: r.modelId });
      walk(r);
    }
  };
  walk(item);
  return byId;
}

export interface BuildGraphOptions {
  project?: string;
  sampleLimit?: number;
  onProgress?: (stage: string, detail?: string) => void;
}

export async function buildGraph(cms: CMS, opts: BuildGraphOptions = {}): Promise<Graph> {
  const sampleLimit = opts.sampleLimit ?? 20;
  const log = opts.onProgress ?? (() => {});
  const startedAt = Date.now();

  log("models", "listing");
  const { results: models } = await cms.getAllModels({ project: opts.project });
  log("models", `${models.length} found`);

  let sampledModels = 0;
  let skippedModels = 0;
  let failedModels = 0;

  const modelNodes: ModelNode[] = models.map((m) => ({
    id: m.id ?? "",
    key: m.key ?? "",
    name: m.name ?? m.key ?? "(untitled)",
    description: m.description,
    fields: schemaFieldsOf(m).map((f) => ({
      id: f.id,
      key: f.key,
      name: f.name,
      type: f.type,
      required: !!f.required,
      multiple: !!f.multiple,
    })),
  }));

  const edges: GraphEdge[] = [];
  const seenEdgeKeys = new Set<string>();

  for (const model of models) {
    const modelId = model.id;
    const modelKey = model.key;
    if (!modelId || !modelKey) continue;

    const schemaFields = schemaFieldsOf(model);
    const refFields = schemaFields.filter((f) => f.type === "reference");
    const groupFields = schemaFields.filter((f) => f.type === "group");

    for (const g of groupFields) {
      edges.push({
        id: `unresolved:${modelId}:${g.id}`,
        sourceModelId: modelId,
        sourceFieldId: g.id,
        sourceFieldKey: g.key,
        fieldType: "group",
        resolved: false,
        reason: "group target not exposed by Integration API",
      });
    }

    if (refFields.length === 0) {
      skippedModels++;
      continue;
    }

    log("sampling", `${modelKey} (${refFields.length} ref fields)`);
    let page;
    try {
      page = await cms.getItemsPage({
        project: opts.project,
        model: modelKey,
        perPage: sampleLimit,
      });
      sampledModels++;
    } catch (err) {
      failedModels++;
      log("sampling-failed", `${modelKey}: ${(err as Error).message}`);
      for (const f of refFields) {
        edges.push({
          id: `unresolved:${modelId}:${f.id}`,
          sourceModelId: modelId,
          sourceFieldId: f.id,
          sourceFieldKey: f.key,
          fieldType: "reference",
          resolved: false,
          reason: "no items available to sample",
        });
      }
      continue;
    }

    const resolvedFieldIds = new Set<string>();

    for (const item of page.results) {
      const refsById = collectReferencedItemsById(item);
      const fields: Field[] = (item.fields ?? []) as Field[];

      for (const f of fields) {
        if (f.type !== "reference") continue;
        const fieldId = f.id;
        if (!fieldId) continue;
        const schemaField = refFields.find((sf) => sf.id === fieldId);
        if (!schemaField) continue;

        const ids = fieldValueAsIds(f.value);
        for (const id of ids) {
          const target = refsById.get(id);
          if (!target?.modelId) continue;
          const key = `${modelId}:${schemaField.id}->${target.modelId}`;
          if (seenEdgeKeys.has(key)) continue;
          seenEdgeKeys.add(key);
          edges.push({
            id: `edge:${key}`,
            sourceModelId: modelId,
            sourceFieldId: schemaField.id,
            sourceFieldKey: schemaField.key,
            targetModelId: target.modelId,
            resolved: true,
          });
          resolvedFieldIds.add(schemaField.id);
        }
      }
    }

    for (const f of refFields) {
      if (resolvedFieldIds.has(f.id)) continue;
      edges.push({
        id: `unresolved:${modelId}:${f.id}`,
        sourceModelId: modelId,
        sourceFieldId: f.id,
        sourceFieldKey: f.key,
        fieldType: "reference",
        resolved: false,
        reason: "no referenced items in sampled rows",
      });
    }
  }

  const unresolvedCount = edges.filter((e) => !e.resolved).length;
  const resolvedCount = edges.length - unresolvedCount;
  const elapsedMs = Date.now() - startedAt;
  log(
    "done",
    `${modelNodes.length} models · sampled ${sampledModels} · skipped ${skippedModels} (no refs) · failed ${failedModels} · ${resolvedCount} resolved / ${unresolvedCount} unresolved edges · ${elapsedMs}ms`,
  );

  return {
    models: modelNodes,
    edges,
    meta: {
      fetchedAt: new Date().toISOString(),
      sampleLimit,
      modelCount: modelNodes.length,
      edgeCount: edges.length - unresolvedCount,
      unresolvedCount,
    },
  };
}
