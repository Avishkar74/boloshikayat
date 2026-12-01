import { channelById, type InfoRequestSpec, type StepCode, type SubmitMode } from "@bolo/shared";
import type { Browser, BrowserContext, Page } from "playwright";
import type { JsonModel } from "./model.ts";
import { NoAnswerError, type Citizen, type ClaimedComplaint, type FilingResult, type PortalFiler } from "../../types.ts";

// The AI browser agent (TRD decision 36): files on any portal in the coverage sheet without a script written for
// it. Each turn it lists what can be clicked or typed on the page, asks the model for one action, and does it.
// Rules the code enforces whatever the model says:
//   - before the user approved, only links, form fields and navigation buttons (Next, Back, Search) are pressed;
//     every other button is refused, so a submit in a language the code cannot read is refused too;
//   - personal details come only from the profile or from asking the user, never invented;
//   - rehearsal stops after approval (asking a practice OTP, which is dropped); nothing is submitted. Live records progress("submitting") before the first
//     button after approval that is not about the OTP;
//   - an OTP is never asked for as a detail (details are stored), shown to the model or left in a screenshot;
//     passwords, captchas and ID numbers end the job;
//   - the approval list is what the code itself typed or chose, not the model's account of it, and there is
//     no approval until the complaint's text is in the form (a mobile number alone is not a filled form);
//   - a complaint number counts only if the page shows it after the submit button was pressed;
//   - personal details are typed only on the portal's own site, a government site, or an https site that one
//     of those links to (a city's complaint system often lives on another address).
// Logins, captchas and forms it cannot understand end with a reason; the user then files it themselves.

export const NAVIGATION = /^\s*(next|continue|back|previous|search|add|upload|आगे|अगला|पीछे)(?![\w])/i;
export const SUBMIT_LIKE = /submit|register|lodge|send|confirm|proceed|save|finish|सबमिट|जमा|दर्ज/i;
const ABOUT_OTP = /otp|verify|ओटीपी/i;
const NEVER_ASKED = /password|aadhaar|aadhar|passport|bank|account number|पासवर्ड|आधार/i;
const OTP_BOXES = "input[autocomplete=one-time-code], input[name*=otp i], input[id*=otp i], [data-bolo-secret]";
const MAX_STEPS = 40;
const MAX_STUCK = 5; // failed or refused actions in a row: give up rather than spend more model calls
const HISTORY = 10;

type Action = {
  action: "fill" | "select" | "click" | "check" | "ask" | "review" | "otp" | "done" | "give_up";
  index?: number;
  value?: string;
  /** ask: what to ask the user; give_up: why. */
  reason?: string;
  question?: { field: string; label: string };
  ticket?: string;
};

const SCHEMA = {
  type: "object",
  properties: {
    action: { type: "string", enum: ["fill", "select", "click", "check", "ask", "review", "otp", "done", "give_up"] },
    index: { type: "integer", description: "The element's number from the list" },
    value: { type: "string", description: "Text to type, or the option to choose" },
    reason: { type: "string", description: "Why: for ask, the reason the portal needs it; for give_up, one of login_required, captcha, form_unclear, not_a_complaint_form" },
    question: { type: "object", properties: { field: { type: "string" }, label: { type: "string" } }, required: ["field", "label"] },
    ticket: { type: "string", description: "The grievance or complaint number the portal shows after submitting" },
  },
  required: ["action"],
};

const SYSTEM = `You file a citizen's civic complaint on an Indian government grievance portal, one action per turn.
You get the complaint, what we know about the citizen, the phase, your recent actions and the page: its text and
a numbered list of the elements you can type into, choose from or press.
- Fill every required field from the complaint and the citizen's details. Choose dropdown options that match the
  problem (department, category) and the place (state, district, city, ward). Prefer the most specific match.
- Never invent personal details (name, mobile, address, gender, parent's name, ID numbers). If one is needed and
  not known, action "ask" with a short field id, a label, and the reason the portal needs it.
- If the page needs a login, an account, registration or a captcha before the complaint form, action "give_up" with
  reason login_required or captcha. A portal that wants to send an OTP or verify the mobile number before it shows
  the complaint form needs a login: give_up login_required. An OTP box inside a
  complaint form that is already shown is fine: leave it empty and fill every other field; it is filled after approval.
- If it is not a complaint form or you cannot make sense of it, give_up form_unclear.
- Phase "fill": when everything is filled and the next button would submit, send an OTP or confirm, action "review"
  (the citizen is shown every value you entered). Never press such a button in this phase.
- Phase "submit": the citizen approved. Press the buttons that send the OTP and submit. When the page asks for the
  OTP, action "otp" with the index of the OTP box. When the portal shows that the complaint was registered, action
  "done" with the complaint or grievance number it shows.
- Use "click" to move between steps or open the form; "check" for a checkbox or radio.`;

type Snapshot = { url: string; title: string; text: string; elements: string[] };

/** The page as the model sees it: its text and every visible control, numbered via data-bolo-idx. */
async function snapshot(page: Page): Promise<Snapshot> {
  return page.evaluate((secret) => {
    const visible = (e: Element) => { const r = (e as HTMLElement).getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
    const label = (e: Element) => {
      const el = e as HTMLInputElement;
      const byFor = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent : "";
      return [el.getAttribute("aria-label"), byFor, el.closest("label")?.textContent, el.placeholder, el.name, el.title]
        .map((s) => (s ?? "").replace(/\s+/g, " ").trim()).find(Boolean) ?? "";
    };
    // numbers from the last turn must go: a field hidden since then would shadow the one now carrying its number
    for (const e of document.querySelectorAll("[data-bolo-idx]")) e.removeAttribute("data-bolo-idx");
    const out: string[] = [];
    let i = 0;
    for (const e of document.querySelectorAll("input, select, textarea, button, a[href], [role=button], [role=combobox]")) {
      if (out.length >= 120) break;
      const el = e as HTMLInputElement; const sel = e as HTMLSelectElement;
      if (el.type === "hidden" || el.disabled || !visible(e)) continue;
      el.setAttribute("data-bolo-idx", String(i));
      const tag = e.tagName.toLowerCase();
      const text = (e.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
      let line = `[${i}] ${tag}${el.type && tag === "input" ? `:${el.type}` : ""} "${label(e) || text}"`;
      if (tag === "select") line += ` selected="${sel.selectedOptions[0]?.textContent?.trim() ?? ""}" options: ${[...sel.options].slice(0, 40).map((o) => o.textContent?.trim()).filter(Boolean).join(" | ")}`;
      else if (tag === "input" && (el.type === "checkbox" || el.type === "radio")) line += el.checked ? " (checked)" : "";
      else if (tag === "input" || tag === "textarea") line += !el.value ? " (empty)" : el.matches(secret) ? " (filled)" : ` value="${el.value.slice(0, 60)}"`;
      if (el.required) line += " required";
      out.push(line);
      i++;
    }
    return { url: location.href, title: document.title, text: (document.body?.innerText ?? "").replace(/\s+/g, " ").slice(0, 2500), elements: out };
  }, `${OTP_BOXES}, input[type=password]`);
}

/** A picture of the page with the OTP box masked: a code is never stored, not even in a screenshot. */
const picture = (page: Page, fullPage = true) => page.screenshot({ fullPage, mask: [page.locator(OTP_BOXES)] });
/** Whether personal details may be typed here: the portal's own site, or another government site. */
export function trustedSite(portalUrl: string, current: string): boolean {
  const [a, b] = [new URL(portalUrl).hostname, new URL(current).hostname];
  const owner = (h: string) => h.split(".").slice(/\.(co|org|net|gov|nic)\.in$/.test(h) ? -3 : -2).join(".");
  return a === b || /(^|\.)(gov|nic)\.in$/.test(b) || owner(a) === owner(b);
}

export type AgentOptions = {
  mode?: SubmitMode; openContext?: (browser: Browser) => Promise<BrowserContext>; urlFor?: (portalId: string) => string | undefined;
  /** One line per step: the action, the field's label and how it went. Never what was typed. */
  log?: (line: string) => void;
};

export class AgentFiler implements PortalFiler {
  readonly portalId = "*";
  private readonly browser: Browser | (() => Promise<Browser>);
  private readonly model: JsonModel;
  private readonly mode: SubmitMode;
  private readonly options: AgentOptions;

  constructor(browser: Browser | (() => Promise<Browser>), model: JsonModel, options: AgentOptions = {}) {
    this.browser = browser;
    this.model = model;
    this.mode = options.mode ?? "rehearsal";
    this.options = options;
  }

  async file(c: ClaimedComplaint, progress: (code: StepCode) => Promise<void>, citizen?: Citizen, signal?: AbortSignal): Promise<FilingResult> {
    const url = c.portal_id ? (this.options.urlFor?.(c.portal_id) ?? channelById(c.portal_id)?.url) : undefined;
    if (!url) return { ok: false, reason: "portal_not_supported" };
    if (!citizen) return { ok: false, reason: "agent_needs_citizen" };
    signal?.throwIfAborted();

    const browser = typeof this.browser === "function" ? await this.browser() : this.browser;
    let context: BrowserContext | undefined;
    const onAbort = () => { void context?.close().catch(() => {}); };
    signal?.addEventListener("abort", onAbort, { once: true });
    let watching = !!citizen.showLive;
    try {
      context = await (this.options.openContext?.(browser) ?? browser.newContext({ locale: "en-IN", viewport: { width: 1280, height: 1400 } }));
      let page = await context.newPage();
      void (async () => { // a picture every 2 s for the app; never fails the filing
        while (watching) {
          const png = await picture(page, false).catch(() => null);
          if (png && watching) await citizen.showLive!(png).catch(() => {});
          await new Promise((r) => setTimeout(r, 2000));
        }
      })();
      await progress("opening_portal");
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
      await progress("filling_details");

      const known: Record<string, string> = {
        ...citizen.answers,
        ...(citizen.profile.full_name ? { full_name: citizen.profile.full_name } : {}),
        ...(citizen.profile.mobile ? { mobile: citizen.profile.mobile } : {}),
        ...(citizen.profile.father_name ? { father_or_spouse_name: citizen.profile.father_name } : {}),
      };
      const complaint = { category: c.category, summary: c.summary, description: c.description, severity: c.severity,
        place: c.address || c.location_text, ward: c.ward, pincode: c.pincode, anonymous: !!c.anonymous_requested };
      const history: string[] = [];
      let phase: "fill" | "submit" = "fill";
      let submitting = false;
      const filled: Record<string, string> = {}; // form label to what was actually typed or chosen
      let described = false; // the complaint's own text is in the form
      let stuck = 0;
      let lastMove = "", repeats = 0;
      const vouched = new Set<string>();
      let followedLink = false; // the last step was a link on a trusted page
      const trusted = () => trustedSite(url, page.url()) || vouched.has(new URL(page.url()).hostname);

      for (let step = 0; step < MAX_STEPS && stuck < MAX_STUCK; step++) {
        signal?.throwIfAborted();
        const newest = context.pages().filter((p) => !p.isClosed()).at(-1);
        if (newest && newest !== page) { // a link that opened a new tab: carry on there
          page = newest;
          await page.waitForLoadState("domcontentloaded", { timeout: 15_000 }).catch(() => {});
          await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
        }
        if (followedLink && page.url().startsWith("https:")) vouched.add(new URL(page.url()).hostname);
        followedLink = false;
        const snap = await snapshot(page);
        const ask = { role: "user" as const, text: JSON.stringify({ phase, complaint, citizen: known, recent_actions: history.slice(-HISTORY), page: snap }) };
        const act = (await this.model.completeJson({ system: SYSTEM, messages: [ask], schema: SCHEMA })) as Action;
        let el = typeof act.index === "number" ? page.locator(`[data-bolo-idx="${act.index}"]`).first() : null;
        if (el && !(await el.count())) el = null; // a number that is not on the page: don't wait 30 s for it
        const elText = el ? await el.evaluate((e) => `${e.textContent ?? ""} ${(e as HTMLInputElement).value ?? ""} ${e.getAttribute("aria-label") ?? ""}`).catch(() => "") : "";
        const label = /^\[\d+\] \S+ "(.*?)"/.exec(snap.elements[act.index ?? -1] ?? "")?.[1]?.replace(/[\s*:]+$/, "");
        const entered = (value: string) => { filled[label || `field ${act.index}`] = value; };
        const note = (s: string) => {
          stuck = /^(failed|refused|no element)/.test(s) ? stuck + 1 : 0;
          history.push(`${act.action}${typeof act.index === "number" ? ` [${act.index}]` : ""}: ${s}`);
          this.options.log?.(`agent ${c.id.slice(0, 8)}: ${history.at(-1)}${label ? ` (${label.slice(0, 40)})` : ""}`);
        };

        const move = JSON.stringify([act.action, act.index, act.value, snap.url, snap.elements]);
        repeats = move === lastMove ? repeats + 1 : 0;
        lastMove = move;
        if (repeats >= 2) break; // the same action on an unchanged page three times: it is getting nowhere

        try {
          switch (act.action) {
            case "fill":
              if (!el) { note("no element"); break; }
              if (!trusted()) return { ok: false, reason: "portal_form_unclear", screenshot: await picture(page) };
              await el.click({ timeout: 5000 }).catch(() => {});
              await el.fill(act.value ?? "", { timeout: 5000 });
              entered(act.value ?? "");
              described ||= (act.value ?? "").length >= 40 || (await el.evaluate((e) => e.tagName === "TEXTAREA"));
              note("ok");
              break;
            case "select":
              if (!el) { note("no element"); break; }
              await el.selectOption({ label: act.value ?? "" }, { timeout: 5000 }).catch(() => el.selectOption(act.value ?? "", { timeout: 5000 }));
              entered(await el.evaluate((e) => (e as HTMLSelectElement).selectedOptions?.[0]?.textContent?.trim() ?? "").catch(() => act.value ?? ""));
              await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
              note("ok");
              break;
            case "check":
              if (!el) { note("no element"); break; }
              await el.check({ timeout: 5000, force: true });
              entered("✓");
              note("ok");
              break;
            case "click": {
              if (!el) { note("no element"); break; }
              const kind = await el.evaluate((e) => {
                const href = e.getAttribute("href") ?? "";
                if (e.tagName === "A") return /^(#|javascript:|$)/i.test(href) ? "button" : "link";
                const type = (e.getAttribute("type") ?? "").toLowerCase();
                if (e.tagName === "INPUT") return ["submit", "button", "image", "reset"].includes(type) ? "button" : "field";
                return e.tagName === "SELECT" || e.tagName === "TEXTAREA" || e.getAttribute("role") === "combobox" ? "field" : "button";
              });
              if (kind === "button" && phase === "fill" && !(NAVIGATION.test(elText) && !SUBMIT_LIKE.test(elText))) {
                note("refused: this button waits for the citizen's approval; if the form is filled, send review");
                break;
              }
              if (kind === "button" && phase === "submit" && !ABOUT_OTP.test(elText) && !submitting) {
                await progress("submitting"); // recorded before the click: from here on this job is never run again
                submitting = true;
              }
              followedLink = kind === "link" && trusted();
              await el.click({ timeout: 5000 });
              await page.waitForTimeout(500); // lets a new tab appear
              await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
              note("ok");
              break;
            }
            case "ask": {
              const field = (act.question?.field ?? "detail").toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 40);
              const wanted = `${field} ${act.question?.label ?? ""}`;
              if (/captcha/i.test(wanted)) return { ok: false, reason: "portal_captcha", screenshot: await picture(page) };
              if (NEVER_ASKED.test(wanted)) return { ok: false, reason: "portal_login_required", screenshot: await picture(page) };
              if (/otp|ओटीपी/i.test(wanted)) { note("refused: never ask for the OTP as a detail; use action otp after approval"); break; }
              const spec: InfoRequestSpec = { field, kind: "text", label: act.question?.label ?? field, reason: act.reason ?? "The portal needs this." };
              const got = await citizen.ask([spec]);
              known[field] = got[field] ?? "";
              note(`answered ${field}`);
              break;
            }
            case "review": {
              if (phase !== "fill") { note("already approved"); break; }
              if (!described) { note("refused: the complaint text is not in the form yet; fill it, or give_up"); break; }
              const screenshot = await picture(page);
              await citizen.approve({ mode: this.mode, screenshot, fields: filled });
              signal?.throwIfAborted();
              if (this.mode !== "live") {
                // the same code step the user meets for real, so the test run shows the whole journey; the code is dropped
                if (citizen.practiceOtp) await citizen.askOtp({ field: "otp_practice", kind: "otp", label: "Practice OTP", reason: "Test run: the portal sent no SMS. Type any 5 digits. Nothing is submitted." });
                return { ok: true, submitted: "simulated", screenshot: await picture(page), filled };
              }
              phase = "submit";
              note("the citizen approved; submit now");
              break;
            }
            case "otp": {
              if (phase !== "submit" || !el || !trusted()) { note("refused: not now"); break; }
              const code = await citizen.askOtp({ field: "otp", kind: "otp", label: "OTP", reason: "The portal sent this code to your mobile to confirm it is you." });
              await el.evaluate((e) => e.setAttribute("data-bolo-secret", "")); // marked before typing, so no picture or snapshot shows it
              await el.fill(code).catch(() => { throw new Error("could not type the OTP"); }); // never let the code reach a log
              note("typed the OTP");
              break;
            }
            case "done":
              if (!submitting) { note("refused: not submitted yet"); break; }
              if (!act.ticket || !(await page.innerText("body")).includes(act.ticket)) return { ok: false, reason: "submit_outcome_unknown", screenshot: await picture(page) };
              return { ok: true, submitted: "live", ticket: act.ticket, screenshot: await picture(page), filled };
            case "give_up":
              this.options.log?.(`agent ${c.id.slice(0, 8)}: gave up (${(act.reason ?? "").slice(0, 80)}) at ${new URL(page.url()).hostname}`);
              return { ok: false, reason: ["login_required", "captcha", "form_unclear", "not_a_complaint_form"].includes(act.reason ?? "") ? `portal_${act.reason}` : "portal_form_unclear",
                screenshot: await picture(page) };
          }
        } catch (e) {
          if (e instanceof NoAnswerError || signal?.aborted) throw e;
          if (submitting) throw e; // after Submit may have been pressed, the runner reports an unknown outcome
          note(`failed: ${String((e as Error).message).split("\n")[0]!.slice(0, 120)}`);
        }
      }
      if (submitting) throw new Error("agent ran out of steps after pressing submit");
      return { ok: false, reason: "portal_form_unclear", screenshot: await picture(page).catch(() => undefined) };
    } finally {
      watching = false;
      signal?.removeEventListener("abort", onAbort);
      await context?.close().catch(() => {});
    }
  }
}

/** iPGRS potholes in Bengaluru keep their tested script; anything it does not cover goes to the AI agent. */
export function withAgentFallback(scripted: PortalFiler, agent: PortalFiler): PortalFiler {
  return {
    portalId: scripted.portalId,
    async file(c, progress, citizen, signal) {
      const r = await scripted.file(c, progress, citizen, signal);
      if (!r.ok && /^(ipgrs_category_not_mapped|location_outside_bengaluru|ipgrs_ward_officer_not_found)/.test(r.reason)) return agent.file(c, progress, citizen, signal);
      return r;
    },
  };
}
