import type { Category } from "@bolo/shared";

// Karnataka iPGRS self-service grievance form (https://ipgrs.karnataka.gov.in/Citizens/GrievanceSelfService),
// as recorded on 29 Nov 2026 into worker/fixtures/ipgrs/. See TRD Appendix A.

export const IPGRS_URL = "https://ipgrs.karnataka.gov.in/Citizens/GrievanceSelfService";

export const IPGRS_SELECTORS = {
  languageToggle: "#chnageLan",
  currentStep: ".pgrs-step-item.is-current",
  next: ".pgrs-next",
  // Step 1: grievance and location
  description: "#grevience_description",
  photo: "#fileUpload",
  district: "#District",
  taluk: "#Taluk",
  village: "#PgrsForVillage",
  pincode: "#pincode",
  address: "#Address",
  // Step 2: classification (each select loads the next over AJAX)
  aiApply: "#gsAiApply",
  department: "#dept_id",
  lineDepartment: "#category_id",
  service: "#sub_categ1_id",
  grievance: "#sub_categ2_id",
  grievanceCategory: "#sub_categ3_id",
  grievanceSubCategory: "#sub_categ4_id",
  officer: "#OfficerPostId",
  // Step 3: citizen details. Send OTP (sendOtp) and Submit (submit) are pressed only after the user approves.
  anonymousYes: 'input[name="is_grievance_anonymous"][value="True"]',
  mobile: "#UserMobileNumber",
  name: "#Name",
  gender: "#GenderType",
  fatherSpouse: "#Father_Spouse_name",
  sendOtp: "#btnOtpGenerate",
  submit: "#subgrie",
  verifyByOtp: 'input[name="mobileVerifyChoice"][value="yes"]',
  otp: "#OTP",
  verifyOtp: "#btnSubmitOTPverify",
  alertClose: ".bootbox-alert .modal-footer button",
  feedbackSkip: ".pfg-skip",
  confirmSubmit: ".pgrs-gconfirm-modal .btn-success",
} as const;

// The form enforces both a 2000-character limit (maxlength) and a 250-word limit (its own validation message).
// The portal's own rules for step 3 (data-val attributes on the fields, TRD Appendix A.3), written so that
// both JavaScript and PostgreSQL regular expressions read them the same way.
export const IPGRS_PATTERNS = {
  name: "^[A-Za-z .-]{2,50}$",
  fatherSpouse: "^[A-Za-z .-]{2,100}$",
  mobile: "^[6-9][0-9]{9}$",
} as const;

export const IPGRS_LIMITS = { descriptionMaxChars: 2000, descriptionMinWords: 25, descriptionMaxWords: 250, addressMaxChars: 200 } as const;

export const BENGALURU_URBAN_DISTRICT = "5";

// shortcut: Bengaluru Urban taluks by nearest centre point (approximate); replace with taluk boundaries if
// complaints near a border land in the wrong taluk. Ids from GET /PgrsTaluk/5.
export const BENGALURU_URBAN_TALUKS: { id: string; name: string; lat: number; lng: number }[] = [
  { id: "11", name: "Bengaluru East", lat: 12.99, lng: 77.70 },
  { id: "29", name: "Bengaluru North", lat: 13.05, lng: 77.55 },
  { id: "148", name: "Bengaluru South", lat: 12.90, lng: 77.57 },
  { id: "180", name: "Yelahanka", lat: 13.10, lng: 77.59 },
  { id: "67", name: "Anekal", lat: 12.71, lng: 77.69 },
];

export function nearestTaluk(lat: number, lng: number): string {
  const d = (t: { lat: number; lng: number }) => (t.lat - lat) ** 2 + ((t.lng - lng) * Math.cos((lat * Math.PI) / 180)) ** 2;
  return [...BENGALURU_URBAN_TALUKS].sort((a, b) => d(a) - d(b))[0]!.id;
}

type Path = {
  department: string; lineDepartment: string; service: string; grievance: string; grievanceCategory: string; officerRole: string;
};

export type Option = { value: string; text: string };

// GBA paths require an officer, listed per BBMP ward: "<Role>-BBMP -<ward no>-<ward name>-Bengaluru Urban".
// The ward is taken only from a ward name that appears in the complaint's own address or location text;
// with no match the worker stops at step 2 instead of guessing a ward.
// Kannada place names are spelled with or without a final "u" (Domlur / Domluru), so both sides drop it.
const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
  .split(" ").map((w) => (w.length > 4 ? w.replace(/u$/, "") : w)).join(" ");

export type WardHint = { no?: number | null; name?: string | null };

// The portal's ward number ("...BBMP -112-Domluru-..."); the numbers are the 198 BBMP ward numbers of the 2012 map.
const optionWardNo = (o: Option): number | null => {
  const m = /BBMP\s*-\s*(\d+)\s*-/.exec(o.text);
  return m ? Number(m[1]) : null;
};

/**
 * Picks the ward officer. Order: the ward number from the complaint's coordinates (exact), then the stored ward
 * name (whole-name match), then a ward name found in the address/location text. No match means no officer is
 * guessed. Kept as one function so the worker has a single place that decides which officer gets a complaint.
 */
export function pickOfficer(options: Option[], role: string, placeText: string, ward?: WardHint): Option | null {
  const candidates = options.filter((o) => o.value && o.text.toLowerCase().startsWith(role.toLowerCase()));
  // "<Role>-BBMP -<no>-<ward name>-Bengaluru Urban": the name may itself contain hyphens ("Kempe-Gowda").
  const wardName = (o: Option) => normalize(/BBMP\s*-\s*\d+\s*-\s*(.+?)\s*-\s*[^-]*$/.exec(o.text)?.[1] ?? o.text.split("-").slice(-2, -1)[0] ?? "");

  if (ward?.no != null) {
    const byNo = candidates.find((o) => optionWardNo(o) === ward.no);
    if (byNo) return byNo;
  }
  const stored = normalize(ward?.name ?? "");
  if (stored.length > 2) {
    const byName = candidates.find((o) => wardName(o) === stored);
    if (byName) return byName;
  }

  const place = ` ${normalize(placeText)} `;
  // Longest ward name first, so "HAL Airport" wins over a shorter name inside it.
  return candidates
    .filter((o) => wardName(o).length > 2 && place.includes(` ${wardName(o)} `))
    .sort((a, b) => wardName(b).length - wardName(a).length)[0] ?? null;
}

// Our category -> iPGRS classification. null means no verified mapping on the portal yet (TODO in Appendix A):
// the worker then stops at step 2 and reports it, rather than guessing or taking the portal's suggestion,
// which sent a Bengaluru pothole to BDA in testing.
export const IPGRS_CLASSIFICATION: Record<Category, Path | null> = {
  // Urban Development > Greater Bengaluru Authority (GBA) > Providing Roads-4 > Facing issues pertaining to road
  // connectivity-4 > "Road available, however broken or not maintained properly-4". Found by walking the GBA
  // catalogue on 29 Nov 2026 (the "-1..-5" suffixes number different road problems). No level-4 options.
  pothole: {
    department: "43", lineDepartment: "697", service: "4477", grievance: "7531", grievanceCategory: "12421",
    officerRole: "Assistant Executive Engineer",
  },
  // TODO(appendix-a): BWSSB > Water Pipeline Issues > Water Pipeline Damaged (43/795/4227/6751) has no
  // level-3 options, which the form requires, so it cannot pass step 2 yet.
  water_supply: null,
  garbage: null, // TODO(appendix-a): GBA has no solid-waste grievance in the catalogue
  streetlight: null, // TODO(appendix-a): only BDA-layout streetlights exist (801/4580); not for city streets
  drainage: null, // TODO(appendix-a): only BDA-layout drains exist (801/4579)
  sewage: null, // TODO(appendix-a)
  illegal_dumping: null, // TODO(appendix-a)
  other: null,
};
