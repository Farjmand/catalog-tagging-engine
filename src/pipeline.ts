import "dotenv/config";
import path from "path";
import { ingest, defaultSamplePath } from "./discover/ingest";
import { distill } from "./distill/index";
import { writeJson, writeCsv } from "./deliver/index";

/**
 * Run: npx ts-node src/pipeline.ts   (reads GEMINI_API_KEY from .env)
 *
 * Wires Discover → Distill → Deliver end to end: ingests the sample
 * supplier data, distills accepted rows into ProductListing[] via the
 * real Gemini-backed generateCopy, and writes the result to
 * output/listings.json and output/listings.csv.
 */
async function main() {
  const { accepted, rejected } = ingest(defaultSamplePath());
  console.log(`Discover phase: ${accepted.length} accepted, ${rejected.length} rejected`);

  const listings = await distill(accepted);
  console.log(`Distill phase: ${listings.length} listings generated`);

  const outputDir = path.join(__dirname, "..", "output");
  const jsonPath = path.join(outputDir, "listings.json");
  const csvPath = path.join(outputDir, "listings.csv");

  writeJson(listings, jsonPath);
  writeCsv(listings, csvPath);
  console.log(`Deliver phase: wrote ${jsonPath} and ${csvPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
