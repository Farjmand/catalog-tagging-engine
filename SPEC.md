# Spec: Deploy Phase (MVP)

## Objective

Turn the existing Discover → Distill → Deliver pipeline (`npm run pipeline`,
currently a one-shot CLI script against a hardcoded sample file) into an
actual running pipeline: a process that watches an inbox directory for new
supplier data files, runs the full pipeline against each one as it lands,
and never silently drops a row — every row either becomes a `ProductListing`
in the output or lands in a rejects/failure log with a reason.

This is still a **toy/MVP pass**, like the Distill & Deliver spec before it:
prove the "runs unattended, nothing vanishes" shape works, not build a
production-grade job queue.

Success looks like: dropping a valid supplier JSON file into `inbox/`
produces a matching output batch (listings + rejects + log) within seconds,
with zero manual intervention, running as a Render Background Worker.

## Tech Stack

- Existing: TypeScript, `ts-node`, `zod`, `@google/genai`, `dotenv`.
- New: `chokidar` (file watcher — debounces write-in-progress events,
  cross-platform-stable in a way raw `fs.watch` isn't).
- Deploy target: **Render Background Worker** + **Persistent Disk**
  (mounted for `inbox/`, `processed/`, `failed/`, `output/`).

## Commands

```text
Build:    npx tsc --noEmit
Test:     npm test                    # existing smoke test + new watcher/failure-isolation tests, no network
Worker:   GEMINI_API_KEY=... npm run watch   # runs the watcher locally, foreground
Pipeline: GEMINI_API_KEY=... npm run pipeline -- <path-to-file>   # one-shot run against a specific file (unchanged shape, now path-parameterized)
```

## Project Structure

```text
src/
  discover/                     → existing, unchanged (ingest() already takes filePath)
  distill/
    index.ts                     → existing; distill() gains per-row failure
                                    isolation (no longer Promise.all-fails
                                    the whole batch on one bad row)
  deliver/
    index.ts                     → existing, unchanged
  deploy/
    watcher.ts                    → chokidar watcher: on new stable file in
                                    inbox/, runs the pipeline against it,
                                    then moves the file to processed/ or
                                    failed/
    runPipeline.ts                 → extracted, path-parameterized version
                                    of pipeline.ts's main() — takes an input
                                    path and an output directory, returns
                                    counts; used by both watcher.ts and the
                                    one-shot CLI
    log.ts                         → thin structured-logging helper
                                    (JSON-lines to stdout: timestamp, runId,
                                    phase, event, counts/error)
  pipeline.ts                    → one-shot CLI entry point, now reads its
                                    input path from argv instead of
                                    defaultSamplePath(), delegates to
                                    runPipeline.ts
data/
  inbox/                        → gitignored, watched directory (mounted on
                                    the Render disk in production)
  processed/                    → gitignored, successfully processed input
                                    files move here
  failed/                       → gitignored, input files that failed to
                                    parse as JSON at all (not row-level
                                    rejects — whole-file failures) move here
output/
  <input-basename>-<timestamp>/
    listings.json
    listings.csv
    rejects.json                → Discover-rejected rows (existing
                                    IngestError[] shape) plus any row that
                                    failed mid-Distill (LLM error after
                                    retries), tagged with which phase
                                    rejected it and why
render.yaml                     → Background Worker service definition,
                                    disk mount, env var group reference
tests/
  pipeline.smoke.test.ts        → existing, unchanged
  runPipeline.test.ts           → new: runs runPipeline() against a temp
                                    input file with a fake generateCopy,
                                    asserts output batch directory shape
  failureIsolation.test.ts      → new: injects a generateCopy that throws
                                    for one specific row, asserts the other
                                    rows still produce listings and the
                                    failing row lands in rejects.json
```

## Code Style

Match existing style: short header comment per file stating what
phase/step it is, explicit interfaces at boundaries, one primary export
per file.

```typescript
// src/deploy/watcher.ts

import chokidar from "chokidar";
import path from "path";
import { runPipeline } from "./runPipeline";
import { log } from "./log";

const INBOX_DIR = path.join(__dirname, "..", "..", "data", "inbox");

/**
 * DEPLOY PHASE — watches data/inbox/ for new supplier files and runs the
 * full pipeline against each one as it lands. Successfully processed
 * files move to data/processed/; files that fail to parse move to
 * data/failed/. Never leaves a file in inbox/ after touching it, so the
 * watcher never reprocesses its own backlog on restart.
 */
export function startWatcher(): void {
  chokidar
    .watch(INBOX_DIR, { awaitWriteFinish: true, ignoreInitial: false })
    .on("add", async (filePath) => {
      const runId = `${path.basename(filePath, ".json")}-${Date.now()}`;
      log({ runId, event: "run.start", filePath });
      try {
        const counts = await runPipeline(filePath, runId);
        log({ runId, event: "run.complete", ...counts });
      } catch (err) {
        log({ runId, event: "run.failed", error: String(err) });
      }
    });
}
```

Naming: `camelCase` functions, `PascalCase` types, one primary export per
file — same convention as Discover/Distill/Deliver.

## Testing Strategy

- **Runner:** `node --test`, same as existing — no new test-runner
  dependency.
- **No new network calls in tests.** Watcher tests use a temp directory,
  not the real `data/inbox/`, and a fake `generateCopy`.
- **Coverage for this phase:**
  - `runPipeline.test.ts` — path-parameterized pipeline run produces the
    expected output batch shape (listings.json, listings.csv,
    rejects.json) from a temp input file.
  - `failureIsolation.test.ts` — proves the core Deploy guarantee: one
    row's LLM failure doesn't take down the batch, and that row is
    traceable in `rejects.json` with a reason.
  - Watcher itself (`watcher.ts`'s chokidar wiring) is **not** unit
    tested in this MVP pass — it's a thin wrapper around `runPipeline`,
    and chokidar's own behavior is out of scope to re-test. Verify it
    manually (drop a file in `data/inbox/`, confirm the output batch and
    file move) before calling the task done.
- `npm test` must stay zero-network, same as before.

## Boundaries

- **Always do:**
  - Validate every `ProductListing` against `ProductListingSchema` before
    writing it out (unchanged from Distill/Deliver spec).
  - Move every file the watcher touches out of `inbox/` (to `processed/`
    or `failed/`) — never leave it there, or the watcher reprocesses it
    on restart.
  - Write every rejected/failed row to `rejects.json` with a reason —
    never let a row disappear between phases.
  - Run `npm test` and `npx tsc --noEmit` before calling a task done.
  - Manually verify the watcher end-to-end (drop a real file, confirm
    output) before considering Deploy complete — this phase can't be
    fully proven by unit tests alone.
- **Ask first:**
  - Adding `chokidar` (or any other new dependency).
  - Changing `ProductListingSchema` or the `IngestError` shape.
  - The Render service configuration (disk size, worker plan/instance
    type) — propose in `render.yaml`, confirm before considering it
    final.
- **Never do:**
  - Call the real Gemini API from an automated test.
  - Commit a `GEMINI_API_KEY`, `.env` file, or anything under
    `data/inbox/`, `data/processed/`, `data/failed/`, or `output/`.
  - Silently drop a row anywhere in the pipeline (this is the whole point
    of this phase).
  - Let one row's failure abort an entire file's batch.
  - Reprocess a file already in `processed/` or `failed/`.

## Success Criteria

- Dropping a valid supplier JSON file into `data/inbox/` (locally, via
  `npm run watch`) produces `output/<basename>-<timestamp>/listings.json`
  and `listings.csv` with real Gemini-generated copy, and moves the input
  file to `data/processed/`.
- Injecting a `generateCopy` that fails for one specific row (via the
  test seam already in `distill()`) proves the rest of the batch still
  completes and the failing row appears in `rejects.json`.
- `npm test` passes, zero network.
- `npx tsc --noEmit` passes.
- `render.yaml` defines a Background Worker + Persistent Disk that, when
  deployed, runs `npm run watch` against the mounted disk's `inbox/`.
- Total build time: ≤ 90 minutes.

## Open Questions

1. Render disk sizing and worker instance type — left as a placeholder in
   `render.yaml`, needs a real decision before production deploy (not
   blocking for this MVP pass, which can be verified locally).
2. What happens to `output/` batches over time (retention/cleanup) is out
   of scope for this pass — flag as a follow-up once this is promoted
   past MVP.
</content>
