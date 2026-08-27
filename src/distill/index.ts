import { GoogleGenAI } from "@google/genai";
import { DiscoveredProduct } from "../discover/ingest";
import { QualityFlag } from "../discover/qualityFlags";
import { ProductListing, ProductListingSchema } from "../discover/schema";

/**
 * DISTILL PHASE (MVP) — deterministic normalization.
 *
 * Resolves the naming-related QualityFlags Discover raised: expands
 * shorthand tokens, strips embedded size tokens, and strips embedded
 * color tokens out of the raw product name. Category/material get their
 * multi-value fields collapsed to a single primary value.
 */

const ABBREV_EXPANSIONS: Record<string, string> = {
  jkt: "jacket",
  wmns: "women's",
  mens: "men's",
  blk: "black",
  pnk: "pink",
  grn: "green",
  wht: "white",
  runnign: "running",
  backpak: "backpack",
};

const COLOR_SLASH_PAIR = /[a-z]{3,}\/[a-z]{3,}/gi;
const COLOR_WORDS = /\b(navy|blue|black|white|green|pink|red|grey|gray|yellow|orange|purple|brown)\b/gi;
const SIZE_PREFIX = /\bsz\.?\s?/gi;
const SIZE_TOKEN = /\b(?:XXS|XS|S|M|L|XL|XXL|\d{2})\b/g;

export function normalizeName(rawName: string, _flags: QualityFlag[]): string {
  let name = rawName;

  for (const [abbrev, expansion] of Object.entries(ABBREV_EXPANSIONS)) {
    name = name.replace(new RegExp(`\\b${abbrev}\\b`, "gi"), expansion);
  }

  name = name.replace(COLOR_SLASH_PAIR, "");
  name = name.replace(COLOR_WORDS, "");
  name = name.replace(SIZE_PREFIX, "");
  name = name.replace(SIZE_TOKEN, "");

  return name.replace(/\s+/g, " ").trim();
}

export function primaryCategory(categoryRaw: string): string {
  return categoryRaw.split("/")[0].trim();
}

export function primaryMaterial(material: string): string {
  return material.split("/")[0].trim();
}

export interface GeneratedCopy {
  productDescription: string;
  tags: string[];
}

export type GenerateCopyFn = (name: string, category: string, material: string) => Promise<GeneratedCopy>;

/**
 * Calls Gemini for a 2-3 sentence SEO product description plus a short
 * list of SEO tags. Fails loudly — no silent fallback — if the API key
 * is missing or the response doesn't parse into the expected shape.
 *
 * This is the default `generateCopy` used by `distill()` — pass a fake
 * in its place to skip the Gemini client entirely (e.g. in tests).
 */
export async function defaultGenerateCopy(name: string, category: string, material: string): Promise<GeneratedCopy> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not set — required for generateCopy()");
  }

  const ai = new GoogleGenAI({ apiKey });
  const prompt = `Write SEO copy for this product listing:
Name: ${name}
Category: ${category}
Material: ${material}

Respond with ONLY a JSON object of this exact shape, no markdown fences, no extra text:
{"productDescription": "2-3 sentence SEO product description", "tags": ["short", "seo", "tags"]}`;

  const response = await ai.models.generateContent({
    model: "gemini-3.6-flash",
    contents: prompt,
  });

  const text = response.text;
  if (!text) {
    throw new Error("generateCopy: Gemini response had no text content");
  }

  let parsed: unknown;
  try {
    const jsonText = text.trim().replace(/^```(?:json)?/, "").replace(/```$/, "").trim();
    parsed = JSON.parse(jsonText);
  } catch (err) {
    throw new Error(`generateCopy: failed to parse Gemini response as JSON: ${text} (${err})`);
  }

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    typeof (parsed as any).productDescription !== "string" ||
    !Array.isArray((parsed as any).tags)
  ) {
    throw new Error(`generateCopy: Gemini response did not match expected shape: ${text}`);
  }

  return parsed as GeneratedCopy;
}

/**
 * Maps each accepted DiscoveredProduct into a full ProductListing:
 * normalizes name/category/material deterministically, then generates
 * description/tags via `generateCopy` (real Gemini by default; inject a
 * fake to keep tests network-free). Validates every result against
 * ProductListingSchema before returning it.
 */
export async function distill(
  items: DiscoveredProduct[],
  generateCopy: GenerateCopyFn = defaultGenerateCopy,
): Promise<ProductListing[]> {
  return Promise.all(items.map((item) => distillOne(item, generateCopy)));
}

async function distillOne(item: DiscoveredProduct, generateCopy: GenerateCopyFn): Promise<ProductListing> {
  const name = normalizeName(item.raw.rawProductName, item.qualityFlags);
  const category = primaryCategory(item.raw.categoryRaw);
  const material = primaryMaterial(item.raw.material);
  const { productDescription, tags } = await generateCopy(name, category, material);

  const listing: ProductListing = {
    name,
    sku: item.raw.sku,
    productDescription,
    category,
    price: item.raw.price,
    material,
    tags,
  };

  const result = ProductListingSchema.safeParse(listing);
  if (!result.success) {
    throw new Error(`distill: ${item.raw.sku} failed ProductListingSchema validation: ${result.error.message}`);
  }

  return result.data;
}
