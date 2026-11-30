// Per-route document titles on the web (WCAG 2.4.2). Pure, so node --test can run it.

/** The i18n key for a route's page name, or null where the page name is not translated (the operator dashboard). */
export function routeTitleKey(pathname: string): string | null {
  const path = pathname.split("?")[0]!.replace(/\/+$/, "") || "/";
  if (path === "/") return "shell.title.landing";
  if (path === "/signin") return "auth.signIn";
  if (path === "/signup") return "auth.signUp";
  if (path === "/onboarding") return "shell.title.onboarding";
  if (path === "/report") return "tabs.report";
  if (path === "/complaints") return "tabs.complaints";
  if (path === "/settings") return "tabs.settings";
  if (path.startsWith("/complaint/")) return "shell.title.complaint";
  if (path === "/admin") return null;
  return "shell.notFound.title";
}

/** "Report · Bolo Shikayat"; the landing page leads with its own title. */
export function pageTitle(page: string | null, app: string): string {
  return page ? `${page} · ${app}` : app;
}
