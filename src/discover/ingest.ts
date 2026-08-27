import fs from "fs";
import path from "path";
import { RawSupplierProduct, RawSupplierProductSchema } from "./schema";
import { profileRow, QualityFlag } from "./qualityFlags";

export interface IngestError {
  index: number;
  sku?: string;
  issues: string[];
}

export interface DiscoveredProduct {
  raw: RawSupplierProduct;
  qualityFlags: QualityFlag[];
}

export interface DiscoveryResult {
  accepted: DiscoveredProduct[];
  rejected: IngestError[];
}

/**
 * DISCOVER PHASE — entry point.
 *
 * Reads raw supplier rows, validates each against RawSupplierProductSchema,
 * and profiles the ones that pass for downstream normalization work.
 * Nothing here mutates the data — Discover's only job is "is this usable,
 * and what's weird about it."
 */
export function ingest(filePath: string): DiscoveryResult {
  const raw = fs.readFileSync(filePath, "utf-8");
  const rows = JSON.parse(raw) as unknown[];

  const accepted: DiscoveredProduct[] = [];
  const rejected: IngestError[] = [];

  rows.forEach((row, index) => {
    const parsed = RawSupplierProductSchema.safeParse(row);
    if (!parsed.success) {
      rejected.push({
        index,
        sku: (row as any)?.sku,
        issues: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
      });
      return;
    }
    accepted.push({
      raw: parsed.data,
      qualityFlags: profileRow(parsed.data),
    });
  });

  return { accepted, rejected };
}

export function defaultSamplePath(): string {
  return path.join(__dirname, "data", "sample-supplier-data.json");
}
