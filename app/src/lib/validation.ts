// Profile rules shared by onboarding and Settings. The name rule matches what iPGRS accepts in step 3
// (letters and spaces, at most 50 characters; TRD Appendix A), so a saved name can be filed later.

export type ProfileInput = { full_name: string; mobile: string; email: string; city: string; father_name: string; address: string };
export type ProfileErrors = Partial<Record<keyof ProfileInput, "required" | "invalid">>;

const NAME = /^[A-Za-zऀ-ॿಀ-೿ .]{2,50}$/;
const MOBILE = /^[6-9]\d{9}$/; // Indian mobile numbers
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Name and mobile are required to file in the user's real name; the rest is optional. */
export function validateProfile(p: ProfileInput): ProfileErrors {
  const errors: ProfileErrors = {};
  const name = p.full_name.trim();
  const mobile = p.mobile.replace(/[\s-]/g, "").replace(/^(\+91|91)(?=\d{10}$)/, "");
  if (!name) errors.full_name = "required";
  else if (!NAME.test(name)) errors.full_name = "invalid";
  if (!mobile) errors.mobile = "required";
  else if (!MOBILE.test(mobile)) errors.mobile = "invalid";
  if (p.email.trim() && !EMAIL.test(p.email.trim())) errors.email = "invalid";
  if (p.father_name.trim() && !NAME.test(p.father_name.trim())) errors.father_name = "invalid";
  if (p.address.trim().length > 400) errors.address = "invalid";
  return errors;
}

/** The values as they are saved: trimmed, mobile without +91 or spaces, empty optional fields as null. */
export function normalizeProfile(p: ProfileInput) {
  return {
    full_name: p.full_name.trim(),
    mobile: p.mobile.replace(/[\s-]/g, "").replace(/^(\+91|91)(?=\d{10}$)/, ""),
    email: p.email.trim() || null,
    city: p.city.trim() || null,
    father_name: p.father_name.trim() || null,
    address: p.address.trim() || null,
  };
}
