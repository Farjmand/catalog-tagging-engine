import { ingest, defaultSamplePath } from "./ingest";

/**
 * Run: npx ts-node src/discover/index.ts
 *
 * Prints the Discover-phase report: what passed validation, what got
 * rejected and why, and the per-row quality flags that Distill will
 * consume next.
 */
function main() {
  const { accepted, rejected } = ingest(defaultSamplePath());

  console.log(`Discover phase: ${accepted.length} accepted, ${rejected.length} rejected\n`);

  for (const item of accepted) {
    console.log(`${item.raw.sku} — "${item.raw.rawProductName}"`);
    console.log(`  flags: ${item.qualityFlags.length ? item.qualityFlags.join(", ") : "none"}`);
  }

  if (rejected.length) {
    console.log("\nRejected rows:");
    for (const r of rejected) {
      console.log(`  [${r.index}] ${r.sku ?? "(no sku)"}: ${r.issues.join("; ")}`);
    }
  }
}

main();
