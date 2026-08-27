import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { ingest, defaultSamplePath } from "../src/discover/ingest";
import { distill, GenerateCopyFn } from "../src/distill/index";
import { writeJson, writeCsv } from "../src/deliver/index";
import { ProductListingSchema } from "../src/discover/schema";

const KNOWN_ABBREVIATIONS = ["jkt", "wmns", "sz"];

const fakeGenerateCopy: GenerateCopyFn = async (name, category, material) => ({
  productDescription: `Fake description for ${name} (${category}, ${material}).`,
  tags: ["fake-tag", category],
});

test("pipeline smoke test: discover -> distill (fake LLM) -> deliver", async () => {
  const { accepted } = ingest(defaultSamplePath());
  assert.ok(accepted.length > 0, "sample data should produce at least one accepted row");

  const listings = await distill(accepted, fakeGenerateCopy);
  assert.equal(listings.length, accepted.length, "one listing per accepted row");

  for (const listing of listings) {
    const result = ProductListingSchema.safeParse(listing);
    assert.ok(result.success, `listing for ${listing.sku} should pass ProductListingSchema`);

    for (const abbrev of KNOWN_ABBREVIATIONS) {
      assert.ok(
        !listing.name.toLowerCase().includes(abbrev),
        `listing name "${listing.name}" should not contain abbreviation token "${abbrev}"`,
      );
    }
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "catalog-engine-deliver-"));
  const jsonPath = path.join(tmpDir, "listings.json");
  const csvPath = path.join(tmpDir, "listings.csv");

  writeJson(listings, jsonPath);
  writeCsv(listings, csvPath);

  const jsonOut = JSON.parse(fs.readFileSync(jsonPath, "utf-8"));
  assert.equal(jsonOut.length, listings.length);

  const csvLines = fs.readFileSync(csvPath, "utf-8").trim().split("\n");
  assert.equal(csvLines.length, listings.length + 1, "CSV should have a header plus one row per listing");
});
