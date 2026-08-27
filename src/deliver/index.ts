import fs from "fs";
import path from "path";
import { ProductListing, ProductListingSchema } from "../discover/schema";

/**
 * DELIVER PHASE (MVP) — write ProductListing[] to disk.
 *
 * Writes the same listings to both a JSON file and a CSV file.
 */

export function writeJson(listings: ProductListing[], filePath: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(listings, null, 2));
}

const CSV_COLUMNS = Object.keys(ProductListingSchema.shape) as (keyof ProductListing)[];

function csvField(value: string | number): string {
  return `"${String(value).replace(/"/g, '""')}"`;
}

export function writeCsv(listings: ProductListing[], filePath: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });

  const header = CSV_COLUMNS.map(csvField).join(",");
  const rows = listings.map((listing) =>
    CSV_COLUMNS.map((col) => {
      const value = listing[col];
      return csvField(Array.isArray(value) ? value.join(",") : value);
    }).join(","),
  );

  fs.writeFileSync(filePath, [header, ...rows].join("\n") + "\n");
}
