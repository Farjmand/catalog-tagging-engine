# Catalog & Tagging Engine — 4D Pipeline

Ingests raw supplier product data, no human in the loop, and turns it into
tagged SEO-ready listings.

## The 4 phases

1. **Discover** (this step) — ingest raw supplier rows, validate them
   against a strict schema, and profile each row for quality issues
   (abbreviations, embedded sizes/colors, multi-value fields). Nothing
   is rewritten here, we just find out what we're dealing with.
2. **Distill** (this step) — normalize the naming issues Discover flagged
   (expand "jkt" to "jacket", strip embedded size/color tokens out of the
   name) and collapse multi-value category/material fields down to a
   primary value. Then calls an LLM (Gemini) to generate the SEO product
   description and tag list for each item, validating every result
   against the `ProductListing` schema.
3. **Deliver** (this step) — write the validated `ProductListing[]` out
   to disk as both JSON and CSV.
4. **Deploy** — wire this up as an actual pipeline: a script or job that
   runs on a schedule / on file-drop, with logging and a place for
   rejected rows to land instead of silently vanishing.

## Run

```
npm run discover   # Discover phase only — prints the accept/reject report
npm run pipeline   # Discover → Distill → Deliver, writes output/listings.{json,csv}
```

`npm run discover` reads `src/discover/data/sample-supplier-data.json`,
validates every row, and prints which rows passed, which got rejected
(and why), and what quality flags each accepted row carries.

`npm run pipeline` runs the full pipeline end to end and requires a
`GEMINI_API_KEY` in `.env` (auto-loaded via `dotenv`) since Distill calls
Gemini to generate copy.

## Files

- `src/discover/schema.ts` — Zod schema for raw input, plus the target
  `ProductListing` contract the whole pipeline builds toward.
- `src/discover/qualityFlags.ts` — flags abbreviations, embedded
  size/color tokens, multi-value category/material fields.
- `src/discover/ingest.ts` — reads + validates + profiles.
- `src/discover/index.ts` — Discover CLI entry point, prints the report.
- `src/distill/index.ts` — deterministic name/category/material
  normalization, plus `generateCopy` (Gemini-backed SEO description +
  tags), assembled and validated into `ProductListing[]` via `distill()`.
- `src/deliver/index.ts` — `writeJson` / `writeCsv`, write listings to
  disk.
- `src/pipeline.ts` — CLI entry point wiring Discover → Distill →
  Deliver end to end.
