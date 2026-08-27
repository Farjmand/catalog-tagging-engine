# Implementation Plan: Distill & Deliver MVP

## Overview

Implement `SPEC.md` — normalize + enrich accepted Discover rows into
`ProductListing[]` (Distill, using a real Gemini call for the SEO copy),
write them to JSON + CSV (Deliver), wire it into one CLI command
(`npm run pipeline`), and prove it with one network-free smoke test.
Target budget: ~60 minutes (real API integration in Task 3a is the one
step most likely to run over — see Risks). Tasks are sized in minutes,
not files — each should be a single small commit.

## Architecture Decisions

- One file per phase (`distill/index.ts`, `deliver/index.ts`) instead of
  the split-module design from the full spec — merge now, split later
  if this gets promoted past MVP.
- Gemini call is real (via `@google/genai`) and is `distill()`'s default
  `generateCopy`; tests inject a fake `generateCopy` instead, so the
  suite stays network-free without the pipeline itself having a
  fallback mode.
- `node --test` (built into Node 18+) instead of adding `vitest` — saves
  an `npm install` round-trip.

## Task List

### Phase 1: Scaffolding (5 min)

- [x] **Task 1: Add npm scripts and output dir**
  - **Description:** Add `"test"` and `"pipeline"` scripts to
    `package.json`; create `.gitignore` entry for `output/`.
  - **Acceptance criteria:**
    - `npm test` runs (even with zero test files, exits 0 or with a
      clear "no tests" message — not a missing-script error)
    - `output/` is gitignored
  - **Verification:** `cat package.json`, `git status` shows no
    `output/` tracked after a later task writes to it
  - **Dependencies:** None
  - **Files:** `package.json`, `.gitignore`
  - **Estimated scope:** XS (1-2 files)

### Phase 2: Distill (20 min)

- [x] **Task 2: Distill — normalize name/category/material**
  - **Description:** In `src/distill/index.ts`, write the deterministic
    part: given a `DiscoveredProduct`, resolve `ABBREVIATED_NAME`,
    `SIZE_EMBEDDED_IN_NAME`, `COLOR_EMBEDDED_IN_NAME` (all clean the
    `name`), and `MULTI_VALUE_CATEGORY` / `MULTI_VALUE_MATERIAL` (split
    on `/`, take first segment) into a `{ name, category, material }`
    object. No LLM call yet.
  - **Acceptance criteria:**
    - `normalizeName("mens jkt navy blue sz M", [...flags])` returns a
      string with no abbreviation token, no size token, no color token
    - `primaryCategory("kitchen/drinkware")` returns `"kitchen"`
    - `primaryMaterial("mesh/rubber")` returns `"mesh"`
  - **Verification:** run via `npx ts-node -e` one-liner against the 3
    sample rows that carry those flags, eyeball output
  - **Dependencies:** Task 1
  - **Files:** `src/distill/index.ts`
  - **Estimated scope:** S (1 file)

- [x] **Task 3a: Install `@google/genai` and write `generateCopy`**
  - **Description:** `npm install @google/genai`. In
    `src/distill/index.ts`, add
    `generateCopy(name, category, material): Promise<{ productDescription: string; tags: string[] }>`
    that constructs a Gemini client from `process.env.GEMINI_API_KEY`,
    sends one prompt asking for a 2-3 sentence SEO product description
    plus a short list of SEO tags, and parses the response into that
    shape (fail loudly with a clear error if `GEMINI_API_KEY` is unset
    or the response doesn't parse — no silent fallback in this
    function).
  - **Acceptance criteria:**
    - With `GEMINI_API_KEY` set, calling `generateCopy(...)` against
      one real sample row returns a non-empty `productDescription` and
      a non-empty `tags` array
  - **Verification:** one-liner run against one sample product, eyeball
    the real Gemini output
  - **Dependencies:** Task 2
  - **Files:** `src/distill/index.ts`, `package.json`
  - **Estimated scope:** S (1 file + 1 dependency)

- [x] **Task 3b: Make `generateCopy` injectable**
  - **Description:** Change the copy-generation call site to accept an
    optional `generateCopy` parameter (same signature as Task 3a's
    function), defaulting to the real Gemini-backed implementation.
    This is the seam Task 8's test uses to avoid network calls — no env
    var branching inside `distill()` itself.
  - **Acceptance criteria:**
    - Passing a fake `generateCopy` fully bypasses the Gemini client
      (no `@google/genai` import touched when a fake is supplied)
  - **Verification:** quick one-liner passing an inline fake function,
    confirm it's used instead of the real one
  - **Dependencies:** Task 3a
  - **Files:** `src/distill/index.ts`
  - **Estimated scope:** XS (1 file, additive)

- [x] **Task 4: Distill — assemble and export `distill()`**
  - **Description:** Wire Tasks 2+3 together into
    `export async function distill(items: DiscoveredProduct[], generateCopy = defaultGenerateCopy): Promise<ProductListing[]>`,
    mapping each `DiscoveredProduct` to a full `ProductListing` (name,
    sku, productDescription, category, price, material, tags) and
    validating each result against `ProductListingSchema` before
    returning it.
  - **Acceptance criteria:**
    - `distill(discoverResult.accepted, fakeGenerateCopy)` returns one
      `ProductListing` per input item with no network call
    - every returned item passes `ProductListingSchema.safeParse(...).success`
  - **Verification:** one-liner: `ingest()` → `distill(..., fake)` → log
    length + schema check
  - **Dependencies:** Task 3b
  - **Files:** `src/distill/index.ts`
  - **Estimated scope:** XS (1 file, additive)

### Checkpoint: Distill works standalone (~30 min elapsed)
- [x] `npx tsc --noEmit` passes
- [x] Manual run of `distill(ingest(...).accepted)` with the real
      `generateCopy` (GEMINI_API_KEY set) produces valid
      `ProductListing[]` with real Gemini-generated copy
- [x] Manual run with a fake `generateCopy` also works — proves the
      injection seam for Task 8

### Phase 3: Deliver (15 min)

- [x] **Task 5: Deliver — JSON writer**
  - **Description:** In `src/deliver/index.ts`, write
    `writeJson(listings: ProductListing[], filePath: string): void`
    (mkdir -p the parent dir, `JSON.stringify(listings, null, 2)`).
  - **Acceptance criteria:**
    - Calling it writes a file that `JSON.parse`s back into an array of
      the same length
  - **Verification:** one-liner write + read-back + length check
  - **Dependencies:** Task 4 (needs `ProductListing[]` to write, can
    stub with a literal array if run standalone)
  - **Files:** `src/deliver/index.ts`
  - **Estimated scope:** XS (1 file)

- [x] **Task 6: Deliver — CSV writer**
  - **Description:** Add `writeCsv(listings: ProductListing[], filePath: string): void`
    to the same file — header row from `ProductListingSchema` keys,
    `tags` joined with `,` inside a quoted field.
  - **Acceptance criteria:**
    - Output file has `listings.length + 1` lines (header + one per row)
  - **Verification:** one-liner write + `readFileSync` + split-lines count
  - **Dependencies:** Task 5
  - **Files:** `src/deliver/index.ts`
  - **Estimated scope:** XS (1 file, additive)

### Checkpoint: Deliver works standalone (~40 min elapsed)
- [x] `npx tsc --noEmit` passes
- [x] JSON and CSV files both write and round-trip correctly

### Phase 4: Wire the pipeline + prove it (15 min)

- [x] **Task 7: `pipeline.ts` CLI entry point**
  - **Description:** `src/pipeline.ts` — call `ingest()`, then
    `distill()` (real `generateCopy`, no override), then
    `writeJson`/`writeCsv` to `output/listings.json` and
    `output/listings.csv`; log accepted/rejected counts like Discover's
    own CLI does. Point `npm run pipeline` at it.
  - **Acceptance criteria:**
    - `GEMINI_API_KEY=... npm run pipeline` runs to completion
    - `output/listings.json` and `output/listings.csv` exist after the
      run, with real Gemini-generated descriptions/tags
  - **Verification:** run the command with the key set, `ls output/`,
    spot-check one description in the JSON
  - **Dependencies:** Tasks 4, 6
  - **Files:** `src/pipeline.ts`, `package.json`
  - **Estimated scope:** XS (1-2 files)

- [x] **Task 8: Smoke test**
  - **Description:** `tests/pipeline.smoke.test.ts` using `node:test` +
    `node:assert`: run discover → `distill(accepted, fakeGenerateCopy)`
    → deliver (to a temp dir) against the sample data, assert output
    count matches `accepted.length`, every item passes
    `ProductListingSchema`, and no `name` field contains a known
    abbreviation token (`"jkt"`, `"wmns"`, `"sz"`) from the raw sample —
    proving normalization actually ran.
  - **Acceptance criteria:**
    - `npm test` passes, zero network calls, no `GEMINI_API_KEY` needed
      (the fake `generateCopy` from Task 3b's seam is what makes this
      possible)
  - **Verification:** `npm test`
  - **Dependencies:** Task 7
  - **Files:** `tests/pipeline.smoke.test.ts`, `package.json` (test script wiring)
  - **Estimated scope:** S (1-2 files)

### Checkpoint: Complete (~65-70 min elapsed)
- [x] `npx tsc --noEmit` passes
- [x] `npm test` passes (fake `generateCopy`, no network)
- [x] `GEMINI_API_KEY=... npm run pipeline` produces valid JSON + CSV
      output from the sample data with real Gemini-generated copy
- [x] All SPEC.md success criteria met
- [x] Ready for review — Deploy phase is the only remaining follow-up

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Node's built-in test runner + `ts-node` interop is fussier than expected | Med | Task 8 is last; if it stalls, fall back to a plain `ts-node` script that `console.assert`s and exits non-zero on failure — still satisfies "no network, no new dep" |
| Regex-based normalization misses an edge case in sample data | Low | Only 6 sample rows; eyeball each in Task 2's manual check rather than trusting regex blindly |
| `@google/genai` SDK surface (model name, response shape) takes longer to get right than expected | Med | Task 3a is isolated and testable with one sample row before Task 4 wires it into the full pipeline — fail fast here rather than discovering it during Task 7 |
| Real API call makes Task 3a/7 verification slower or flaky (rate limits, latency) | Low | Only Tasks 3a and 7 need a live call during development; every other task and the whole test suite (Task 8) run against the fake `generateCopy` |

## Open Questions

- Carried from SPEC.md: Deploy phase design. Doesn't block this plan.
