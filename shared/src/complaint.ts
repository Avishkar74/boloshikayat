import { z } from "zod";

// The fixed schema of TRD F2. The LLM fills StructuredComplaint; the app adds location,
// photos and the routing result to make a Complaint draft.

// English and the 22 scheduled languages of India, as Sarvam supports them (details in languages.ts).
export const LANGUAGES = [
  "en", "hi", "bn", "gu", "kn", "ml", "mr", "od", "pa", "ta", "te",
  "as", "brx", "doi", "kok", "ks", "mai", "mni", "ne", "sa", "sat", "sd", "ur",
] as const;
export const Language = z.enum(LANGUAGES);
export type Language = z.infer<typeof Language>;

export const CATEGORIES = [
  "pothole",
  "garbage",
  "streetlight",
  "drainage",
  "sewage",
  "water_supply",
  "illegal_dumping",
  "other",
] as const;
export const Category = z.enum(CATEGORIES);
export type Category = z.infer<typeof Category>;

// low: inconvenience; medium: affects daily use; high: safety risk or many people affected.
export const SEVERITIES = ["low", "medium", "high"] as const;
export const Severity = z.enum(SEVERITIES);
export type Severity = z.infer<typeof Severity>;

export const StructuredComplaint = z.object({
  category: Category,
  summary: z.string().min(3).max(120),
  description: z.string().min(3).max(2000),
  severity: Severity,
  locationText: z.string().max(300),
  anonymousRequested: z.boolean(),
  userWords: z.string().min(1).max(4000),
});
export type StructuredComplaint = z.infer<typeof StructuredComplaint>;

export const GeoLocation = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  address: z.string().max(500),
  city: z.string().max(100),
  // Optional, from the geocode function and the device; absent on older drafts.
  pincode: z.string().regex(/^\d{6}$/).nullish(),
  ward: z.string().max(100).nullish(), // ward name (BBMP polygon match) or, failing that, the nearby locality text
  accuracyM: z.number().nonnegative().max(100000).nullish(),
  // From the lookup, for routing to a portal (routing.ts); not stored on the complaint.
  state: z.string().max(100).nullish(),
  county: z.string().max(100).nullish(),
  country: z.string().max(2).nullish(),
});
export type GeoLocation = z.infer<typeof GeoLocation>;
