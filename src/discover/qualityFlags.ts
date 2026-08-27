import { RawSupplierProduct } from "./schema";

/**
 * DISCOVER PHASE — data profiling.
 *
 * We don't fix anything here. We just flag the weirdness so the Distill
 * phase knows what normalization / extraction work it needs to do per row
 * (e.g. "this name has a shorthand size code embedded in it").
 */
export type QualityFlag =
  | "ABBREVIATED_NAME"        // raw name uses shorthand (jkt, wmns, sz, blk/pnk...)
  | "SIZE_EMBEDDED_IN_NAME"   // a size token sits inside the raw name string
  | "COLOR_EMBEDDED_IN_NAME"  // a color/slash-color-pair sits inside the raw name
  | "MULTI_VALUE_CATEGORY"    // categoryRaw uses a "parent/child" convention
  | "MULTI_VALUE_MATERIAL"    // material lists more than one substance
  | "SHORT_NAME";             // raw name is unusually terse, low SEO value as-is

const SIZE_TOKEN = /\b(?:sz\.?\s?)?(?:XXS|XS|S|M|L|XL|XXL|\d{2})\b/i;
const COLOR_SLASH = /[a-z]{3,}\/[a-z]{3,}/i;
const ABBREV_TOKENS = ["jkt", "wmns", "mens", "sz", "blk", "pnk", "grn", "wht", "runnign", "backpak"];

export function profileRow(row: RawSupplierProduct): QualityFlag[] {
  const flags: QualityFlag[] = [];
  const name = row.rawProductName.toLowerCase();

  if (ABBREV_TOKENS.some((tok) => name.includes(tok))) {
    flags.push("ABBREVIATED_NAME");
  }
  if (SIZE_TOKEN.test(row.rawProductName)) {
    flags.push("SIZE_EMBEDDED_IN_NAME");
  }
  if (COLOR_SLASH.test(row.rawProductName)) {
    flags.push("COLOR_EMBEDDED_IN_NAME");
  }
  if (row.categoryRaw.includes("/")) {
    flags.push("MULTI_VALUE_CATEGORY");
  }
  if (row.material.includes("/") || row.material.toLowerCase().includes(" blend")) {
    flags.push("MULTI_VALUE_MATERIAL");
  }
  if (row.rawProductName.trim().split(/\s+/).length <= 3) {
    flags.push("SHORT_NAME");
  }

  return flags;
}
