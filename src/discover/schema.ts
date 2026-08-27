import { z } from "zod";

/**
 * DISCOVER PHASE — input contract.
 *
 * This is the shape we require raw supplier data to satisfy before it's
 * allowed further into the pipeline. Nothing here is "enriched" yet —
 * we're just proving the row is usable and typed.
 */
export const RawSupplierProductSchema = z.object({
  sku: z.string().trim().min(1, "SKU is required"),
  rawProductName: z.string().trim().min(1, "Raw product name is required"),
  supplierDescription: z.string().trim().min(1, "Supplier description is required"),
  price: z.number().nonnegative("Price must not be negative"),
  categoryRaw: z.string().trim().min(1, "Raw category is required"),
  material: z.string().trim().min(1, "Material is required"),
});

export type RawSupplierProduct = z.infer<typeof RawSupplierProductSchema>;

/**
 * FINAL PIPELINE CONTRACT — the target shape the whole pipeline is building
 * toward (this is the schema the user specified). Discover does not fill
 * this in — description/tags require the Distill phase's NLP/enrichment
 * step. We define it now so every later phase codes against one contract.
 */
export const ProductListingSchema = z.object({
  name: z.string(),
  sku: z.string(),
  productDescription: z.string(), // SEO description, 2-3 sentences
  category: z.string(),
  price: z.number().nonnegative(),
  material: z.string(),
  tags: z.array(z.string()), // comma-separated SEO keywords, modeled as string[]
});

export type ProductListing = z.infer<typeof ProductListingSchema>;
