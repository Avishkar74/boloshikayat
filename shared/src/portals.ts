// Portal routing (TRD decision 6): Bengaluru -> Karnataka iPGRS, Pune -> Pune PMC, else unsupported.

export const PORTALS = {
  karnataka_ipgrs: { name: "Karnataka iPGRS", anonymousAllowed: false, needsAccount: false },
  pune_pmc: { name: "Pune PMC", anonymousAllowed: false, needsAccount: true },
} as const;
// shortcut: anonymousAllowed is false until Appendix A verifies each portal's option.
export type PortalId = keyof typeof PORTALS;

const CITY_TO_PORTAL: Record<string, PortalId> = {
  bengaluru: "karnataka_ipgrs",
  bangalore: "karnataka_ipgrs",
  "bengaluru urban": "karnataka_ipgrs",
  pune: "pune_pmc",
};

export function portalForCity(city: string): PortalId | null {
  return CITY_TO_PORTAL[city.trim().toLowerCase()] ?? null;
}
