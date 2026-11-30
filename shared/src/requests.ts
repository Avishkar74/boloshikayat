// "Needs you" requests (TRD decision 24): while filling a portal form the worker asks the user for a detail it
// does not have (a father's or mother's name, gender, a name in English letters) or for an OTP. The user is
// notified, answers in the app, and the worker, which keeps the form open, continues.

export type InfoRequestKind = "text" | "choice" | "otp";

export type InfoRequestSpec = {
  /** Stable id; the app translates known fields (needsYou.field.<field>), others show `label`. */
  field: string;
  kind: InfoRequestKind;
  /** English label and reason, used when the app has no translation for this field. */
  label: string;
  reason: string;
  /** A regular expression the answer must match (checked in the app and the database). */
  pattern?: string;
  options?: { value: string; label: string }[];
  /** For the approval request (field "submit_approval"): what the user is asked to approve. */
  preview?: SubmitPreview;
};

/** Rehearsal fills and "submits" against a recorded copy of the portal; live files a real complaint. */
export type SubmitMode = "rehearsal" | "live";

export type SubmitPreview = {
  mode: SubmitMode;
  /** The filled form's picture in the dry-run-screenshots bucket. */
  screenshotPath: string;
  /** Field -> value as filled (name, mobile, address, department, officer, …); the app translates the names. */
  fields: Record<string, string>;
};

/** Fields the app has its own translated label and reason for. */
export const KNOWN_INFO_FIELDS = ["full_name", "full_name_english", "mobile", "gender", "father_spouse_name", "mother_name", "otp", "otp_practice"] as const;
