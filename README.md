# reearth-cms-model-visualizer

Visualize the relationships between models in a [Re:Earth CMS](https://github.com/reearth/reearth-cms) project as an interactive diagram in your browser.

Run the CLI, and a local server starts with a page showing every model as a card and every reference field as an arrow between models.

## Features

- Fetches all models in a project via [`@reearth/cms-api`](https://www.npmjs.com/package/@reearth/cms-api)
- Infers reference targets by sampling items and inspecting `referencedItems`
- ER-style diagram powered by React Flow and [ELK](https://github.com/kieler/elkjs)
- Switchable layout algorithms (force, stress, layered, tree, radial, rect packing, …)
- Toggle field visibility (compact mode collapses multiple edges between two models into a single arrow; bidirectional pairs become double-headed arrows)
- Drag nodes to rearrange; export the whole diagram as a PNG
- Single-file HTML frontend (React and friends are loaded via `esm.sh` — no bundler needed)

## Requirements

- Node.js 18 or later
- A Re:Earth CMS Integration API token with access to the target project

## Setup

```sh
git clone <this repo>
cd reearth-cms-model-visualizer
npm install
cp .env.example .env   # then fill in the values
npm run build
```

## Usage

```sh
node dist/cli.js
# or, from source:
npm run dev
```

The CLI starts a local HTTP server, prints the URL, and opens it in your default browser. The page fetches `/api/graph` which calls the CMS once, caches the result for 30 seconds, and returns a `{ models, edges }` document. React Flow + ELK then lay it out on the client.

## Configuration

Environment variables (loaded from `.env`):

| Name              | Required | Default | Description                                                                 |
|-------------------|----------|---------|-----------------------------------------------------------------------------|
| `CMS_BASE_URL`    | yes      |         | Base URL of the CMS server (e.g. `https://cms.example.com`)                 |
| `CMS_TOKEN`       | yes      |         | Bearer token for the Integration API                                        |
| `CMS_PROJECT`     | yes      |         | Project ID or alias                                                         |
| `CMS_WORKSPACE`   | no       |         | Workspace ID or alias. Omit to use the legacy (non-workspace-scoped) API    |
| `PORT`            | no       | `5173`  | HTTP port for the local server                                              |
| `SAMPLE_LIMIT`    | no       | `20`    | Number of items sampled per model to resolve reference targets              |
| `NO_OPEN`         | no       |         | Set to any value to disable auto-opening the browser                        |

## How it works

### Reference resolution via item sampling

The Integration API's `schemaField` only tells us *that* a field has `type: "reference"` or `type: "group"` — it doesn't tell us *which* model or group the field points to. To recover the targets, the tool:

1. Calls `cms.getAllModels()` to list every model.
2. For each model that has one or more reference fields, calls `cms.getItemsPage({ perPage: SAMPLE_LIMIT })`.
3. For every sampled item, walks `item.referencedItems[]` and uses each referenced item's `modelId` to infer the target model of the corresponding reference field.
4. Deduplicates the resulting `(sourceModel, sourceField) → targetModel` edges.

Consequences of this approach:

- Fields that have **never** been filled with a reference value stay "unresolved". The diagram still shows them in the field list but without an arrow.
- **Group fields** cannot currently be resolved. The Integration API does not expose the group ID on a schema field, and the item payload doesn't disambiguate between groups either.
- Fetching is sequential per model but items are fetched in pages; for projects with many models and large schemas the initial load can take a few seconds.

### Layout

- Nodes and edges are computed server-side, then sent to the client.
- The client feeds them into ELK via `elkjs`. Several preset algorithms are available in the toolbar.
- React Flow renders the nodes. Each reference field has its own handle on the right edge of the field row; each model has a single target handle on its left edge.
- When **Hide fields** is enabled, a model collapses to just its header, and all edges between two models are merged into a single arrow. Bidirectional relations (A → B and B → A) become a double-headed arrow.

### Project layout

```
src/
  cli.ts      # loads .env, starts the HTTP server, opens the browser
  server.ts   # Hono app: GET / (HTML) and GET /api/graph (JSON, 30 s cache)
  graph.ts    # CMS fetching + reference resolution via item sampling
  html.ts     # single-file HTML + client JS (React / React Flow / ELK via esm.sh)
```

## API wishlist

While building this tool we hit several rough edges in the Integration API that forced workarounds. The following additions to either `@reearth/cms-api` or the underlying OpenAPI schema (`schemas/integration.yml`) would let us delete meaningful chunks of code.

### 1. Expose the reference target on `schemaField`

This is the most impactful change by far.

Currently:

```yaml
schemaField:
  properties:
    id: { type: string }
    key: { type: string }
    type: { $ref: '#/components/schemas/valueType' }
    name: { type: string }
    required: { type: boolean }
    multiple: { type: boolean }
```

The GraphQL schema used by the admin UI already carries the information we need (`SchemaFieldReference.modelId`, `schemaId`, `correspondingFieldId` and `SchemaFieldGroup.groupId`). If the Integration API exposed a `typeProperty` discriminated union on `schemaField`, reference and group targets could be read directly:

```yaml
schemaField:
  properties:
    ...
    typeProperty:
      oneOf:
        - $ref: '#/components/schemas/schemaFieldReference'
        - $ref: '#/components/schemas/schemaFieldGroup'
        - $ref: '#/components/schemas/schemaFieldSelect'
        # ...
schemaFieldReference:
  properties:
    modelId: { type: string }
    schemaId: { type: string }
    correspondingFieldId: { type: string, nullable: true }
```

Impact on this project:

- The entire item-sampling step in `src/graph.ts` disappears.
- The tool stops depending on actual data being present in the CMS; empty models can be visualized too.
- Group fields become resolvable, so the diagram can show group boxes and their edges.
- `correspondingFieldId` lets us render a bidirectional pair as a single edge up front, instead of inferring it from two independent references.

### 2. A dedicated "schema graph" endpoint

Even with (1) in place, a single call like:

```
GET /{workspace}/projects/{project}/schema-graph
```

returning every model with its fields *and* every resolved reference in one document, would remove the N+1 pattern (`getAllModels` → N × `getItemsPage`) and collapse the server code to a single request.

Shape sketch:

```jsonc
{
  "models": [ { "id": "...", "key": "city", "fields": [ ... ] }, ... ],
  "groups": [ { "id": "...", "key": "...", "fields": [ ... ] }, ... ],
  "references": [
    { "fromModel": "city", "fromField": "bldg", "toModel": "plateau-bldg", "corresponding": "..." },
    ...
  ]
}
```

### 3. Discriminated union for `field.value` in TypeScript

`field.value` is typed as `unknown` because OpenAPI can't express "the shape of `value` depends on the value of `type`". For consumers that do need item data (us, when sampling), that means ad-hoc casts.

If `@reearth/cms-api` shipped a typed helper:

```ts
type TypedField =
  | { type: "reference"; value: string | string[]; /* ... */ }
  | { type: "text"; value: string | null; /* ... */ }
  | ...;

export function typedField(f: Field): TypedField;
```

reference extraction in `graph.ts` wouldn't need `fieldValueAsIds(value: unknown)`.

### 4. Optional `includeReferences` / `expand` flag on `getItemsPage`

Today `referencedItems` is populated automatically, which is convenient for our sampling use case but wasteful when we only care about field values. A flag to opt in/out, or to only expand specific fields, would make the sampling step faster and cheaper on the server side.

### 5. Stable, low-cardinality "schema changed" webhook or ETag

The graph endpoint caches for 30 seconds on the server. For a collaborative CMS this could be longer if we had a cheap way to tell whether the schema has changed. Either a `schema.updated` webhook or an `If-None-Match` contract on the schema JSON would let the visualizer serve a stale graph and only rebuild when it's truly stale.

---

None of these are blockers — the tool works today — but (1) alone would turn `graph.ts` from a ~180-line sampling engine into a thin mapping from API response to diagram edges.

## Development

```sh
npm run typecheck    # tsc --noEmit
npm run dev          # tsx src/cli.ts (no build)
npm run build        # tsc → dist/
```

When adjusting the frontend (React Flow, ELK config, styles), edit `src/html.ts`; there is no separate bundler step. `tsc` just emits the file as-is and the server inlines it into the page.

## License

MIT
