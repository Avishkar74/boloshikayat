import { STATES, type ComplaintState } from "@bolo/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Image, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { MapPicker } from "../components/MapPicker";
import {
  adminSignIn, adminSignOut, adminSignedUrl, adminWho, loadComplaintDetail, loadOverview, watchEverything,
  type AdminComplaint, type AdminJob, type AdminMessages, type AdminProfile, type AdminSteps,
} from "../lib/admin";
import { portalName } from "../lib/portalName";
import { fonts, hit, radii, spacing, tokens } from "../theme";
import { Button as KitButton, Heading, StatusPill, pillForState } from "../ui";

// Admin dashboard at /admin (TRD decision 22): every user, complaint, step, conversation, photo, filing job and
// dry-run screenshot, live. Read-only. Operator tool, so its own labels are English only; data labels
// (categories, states, steps) reuse the app's translations.

type Overview = Awaited<ReturnType<typeof loadOverview>>;
type Tab = "complaints" | "users" | "jobs";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—");
const short = (id: string) => id.slice(0, 8);

export default function Admin() {
  const [who, setWho] = useState<string | "not_admin" | null | undefined>(undefined);
  const check = useCallback(() => adminWho().then(setWho).catch(() => setWho(null)), []);
  useEffect(() => { check(); }, [check]);

  if (who === undefined) return <Center><ActivityIndicator color={tokens.primary} /></Center>;
  if (who === null) return <SignIn onDone={check} />;
  if (who === "not_admin") {
    return (
      <Center>
        <View style={styles.card}>
          <Heading level={1} token="h2">This account is not an admin</Heading>
          <Text style={styles.muted}>Ask the project owner to add it to public.admins (docs/DEVELOPMENT.md).</Text>
          <Button label="Sign out" onPress={() => adminSignOut().then(check)} />
        </View>
      </Center>
    );
  }
  return <Dashboard email={who} onSignOut={() => adminSignOut().then(check)} />;
}

function SignIn({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true); setError(null);
    try { await adminSignIn(email, password); onDone(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <Center>
      <View style={[styles.card, { width: 360, maxWidth: "100%" }]}>
        <Heading level={2} token="h2" style={styles.brand}>Bolo Shikayat</Heading>
        <Heading level={1} token="h2">Admin sign in</Heading>
        <Text style={styles.label}>Email</Text>
        <TextInput style={styles.input} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address"
          autoComplete="email" accessibilityLabel="Email" />
        <Text style={styles.label}>Password</Text>
        <TextInput style={styles.input} value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password"
          onSubmitEditing={submit} accessibilityLabel="Password" />
        {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        <Button label={busy ? "Signing in…" : "Sign in"} onPress={submit} disabled={busy || !email || !password} />
      </View>
    </Center>
  );
}

function Dashboard({ email, onSignOut }: { email: string; onSignOut: () => void }) {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("complaints");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(() => loadOverview().then((d) => { setData(d); setError(null); }).catch((e) => setError(e.message)), []);
  useEffect(() => {
    load();
    // a filing run sends several changes within a second; reload once after they settle
    const stop = watchEverything(() => { if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(load, 400); });
    return () => { stop(); if (timer.current) clearTimeout(timer.current); };
  }, [load]);

  const names = useMemo(() => new Map((data?.profiles ?? []).map((p) => [p.id, p])), [data]);
  if (!data) return <Center>{error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color={tokens.primary} />}</Center>;

  const count = (s: ComplaintState) => data.complaints.filter((c) => c.state === s).length;
  const practice = data.complaints.filter((c) => c.state === "filed" && !c.ticket_number).length;
  const stats: [string, number][] = [
    ["Users", data.profiles.length], ["Complaints", data.complaints.length], ["Filing now", count("filing")],
    ["Needs user", count("needs_you")], ["Ready to file", practice], ["Failed", count("failed")],
  ];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.page}>
      <View style={styles.topbar}>
        <View>
          <Heading level={1} token="h2" style={styles.brand}>Bolo Shikayat · Admin</Heading>
          <Text style={styles.muted}>Live · read-only · {email}</Text>
        </View>
        <View style={styles.row}>
          <Button label="Refresh" kind="secondary" onPress={load} />
          <Button label="Sign out" kind="secondary" onPress={onSignOut} />
        </View>
      </View>
      {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}

      <View style={styles.stats}>
        {stats.map(([label, n]) => (
          <View key={label} style={styles.stat}>
            <Text style={styles.statN}>{n}</Text>
            <Text style={styles.muted}>{label}</Text>
          </View>
        ))}
      </View>

      <View style={styles.tabs} accessibilityRole="tablist">
        {([["complaints", `Complaints (${data.complaints.length})`], ["users", `Users (${data.profiles.length})`],
          ["jobs", `Filing jobs (${data.jobs.length})`]] as [Tab, string][]).map(([id, label]) => (
          <Pressable key={id} onPress={() => setTab(id)} accessibilityRole="tab" accessibilityState={{ selected: tab === id }}
            style={[styles.tab, tab === id && styles.tabOn]}>
            <Text style={[styles.tabText, tab === id && styles.tabTextOn]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {tab === "complaints" && <Complaints rows={data.complaints} jobs={data.jobs} names={names} />}
      {tab === "users" && <Users rows={data.profiles} complaints={data.complaints} />}
      {tab === "jobs" && <Jobs rows={data.jobs} complaints={data.complaints} />}
    </ScrollView>
  );
}

function Complaints({ rows, jobs, names }: { rows: AdminComplaint[]; jobs: AdminJob[]; names: Map<string, AdminProfile> }) {
  const { t } = useTranslation();
  const [state, setState] = useState<ComplaintState | "all">("all");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const q = query.trim().toLowerCase();
  const shown = rows.filter((c) => (state === "all" || c.state === state) && (!q ||
    [c.summary, c.description, c.address, c.location_text, c.city, names.get(c.user_id)?.full_name, c.id]
      .some((v) => v?.toLowerCase().includes(q))));

  return (
    <View>
      <View style={[styles.row, { flexWrap: "wrap", marginBottom: spacing[3] }]}>
        {(["all", ...STATES] as const).map((s) => (
          <Pressable key={s} onPress={() => setState(s)} accessibilityRole="button" accessibilityState={{ selected: state === s }}
            style={[styles.filter, state === s && styles.filterOn]}>
            <Text style={[styles.filterText, state === s && { color: tokens.onPrimary }]}>{s === "all" ? "All" : t(`state.${s}`)}</Text>
          </Pressable>
        ))}
        <TextInput style={[styles.input, { flex: 1, minWidth: 220, marginTop: 0 }]} value={query} onChangeText={setQuery}
          placeholder="Search summary, address, user, id" accessibilityLabel="Search complaints" />
      </View>
      {shown.length === 0 && <Text style={styles.muted}>No complaints match.</Text>}
      {shown.map((c) => {
        const user = names.get(c.user_id);
        return (
          <View key={c.id} style={styles.item}>
            <Pressable onPress={() => setOpen(open === c.id ? null : c.id)} accessibilityRole="button"
              accessibilityState={{ expanded: open === c.id }} style={styles.itemHead}>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemTitle}>{c.summary || "(no summary yet)"}</Text>
                <Text style={styles.muted}>
                  {c.category ? t(`category.${c.category}`) : "—"} · {c.severity ? t(`severity.${c.severity}`) : "—"} · {c.city ?? "no city"}
                  {" · "}{user?.full_name || `user ${short(c.user_id)}`}{c.anonymous_requested ? " (asked anonymous)" : ""} · {when(c.created_at)}
                </Text>
              </View>
              <StatusPill label={c.state === "filed" && !c.ticket_number ? t("state.dryRunDone") : t(`state.${c.state}`)} {...pillForState(c.state, !c.ticket_number)} />
            </Pressable>
            {open === c.id && <ComplaintDetail c={c} jobs={jobs.filter((j) => j.complaint_id === c.id)} user={user} />}
          </View>
        );
      })}
    </View>
  );
}

function ComplaintDetail({ c, jobs, user }: { c: AdminComplaint; jobs: AdminJob[]; user?: AdminProfile }) {
  const { t } = useTranslation();
  const [detail, setDetail] = useState<{ steps: AdminSteps; messages: AdminMessages } | null>(null);
  const [images, setImages] = useState<{ photos: string[]; screenshot: string | null }>({ photos: [], screenshot: null });
  const shot = jobs.find((j) => j.screenshot_path)?.screenshot_path ?? null;
  const lastStep = jobs[0]?.updated_at; // reload the timeline when a job moves

  useEffect(() => { loadComplaintDetail(c.id).then(setDetail).catch(() => {}); }, [c.id, c.updated_at, lastStep]);
  useEffect(() => {
    Promise.all([
      Promise.all(c.photo_paths.map((p) => adminSignedUrl("complaint-photos", p))),
      shot ? adminSignedUrl("dry-run-screenshots", shot) : Promise.resolve(null),
    ]).then(([photos, screenshot]) => setImages({ photos: photos.filter(Boolean) as string[], screenshot }));
  }, [c.photo_paths.join(","), shot]);

  const fields: [string, string | null][] = [
    ["Complaint id", c.id], ["User", `${user?.full_name ?? "—"} · ${user?.mobile ?? "no mobile"} · ${c.user_id}`],
    ["Portal", c.portal_id ? portalName(t, c.portal_id) : "not chosen"], ["Language", c.language],
    ["Ticket", c.ticket_number], ["Failure reason", c.failure_reason], ["Needs you reason", c.needs_you_reason],
    ["Created", when(c.created_at)], ["Confirmed", when(c.confirmed_at)], ["Updated", when(c.updated_at)],
  ];
  return (
    <View style={styles.detail}>
      <View style={styles.cols}>
        <View style={styles.col}>
          <Block title="Details">
            {fields.filter(([, v]) => v).map(([k, v]) => (
              <Text key={k} style={styles.kv}><Text style={styles.k}>{k}: </Text>{v}</Text>
            ))}
          </Block>
          <Block title="Description (as filed)"><Text style={styles.text}>{c.description || "—"}</Text></Block>
          <Block title="User's own words"><Text style={styles.text}>{c.user_words || "—"}</Text></Block>
          <Block title="Conversation">
            {!detail ? <ActivityIndicator color={tokens.primary} /> : detail.messages.length === 0
              ? <Text style={styles.muted}>No messages saved.</Text>
              : detail.messages.map((m) => (
                <Text key={m.id} style={styles.kv}>
                  <Text style={styles.k}>{m.role === "user" ? `User (${m.mode})` : "Agent"}: </Text>{m.text}
                </Text>
              ))}
          </Block>
        </View>
        <View style={styles.col}>
          <Block title="Where">
            <Text style={styles.text}>{c.address || c.location_text || "No location"}</Text>
            {c.location_text && c.address && <Text style={styles.muted}>User said: {c.location_text}</Text>}
            {c.lat != null && c.lng != null && (
              <>
                <Text style={styles.link} accessibilityRole="link"
                  onPress={() => Linking.openURL(`https://www.openstreetmap.org/?mlat=${c.lat}&mlon=${c.lng}#map=18/${c.lat}/${c.lng}`)}>
                  {c.lat.toFixed(5)}, {c.lng.toFixed(5)} ↗
                </Text>
                <MapPicker lat={c.lat} lng={c.lng} height={180} />
              </>
            )}
          </Block>
          <Block title="Activity">
            {!detail ? <ActivityIndicator color={tokens.primary} /> : detail.steps.length === 0
              ? <Text style={styles.muted}>Nothing yet.</Text>
              : detail.steps.map((s) => (
                <Text key={s.id} style={styles.kv}>
                  <Text style={styles.k}>{when(s.created_at)}  </Text>
                  {t(`steps.${s.code}`, { portal: s.params.portal ? t(`portal.${s.params.portal}`) : "" })}
                  {Object.keys(s.params).some((k) => k !== "portal") && (
                    <Text style={styles.muted}>  {JSON.stringify({ ...s.params, portal: undefined })}</Text>
                  )}
                </Text>
              ))}
          </Block>
          <Block title={`Filing jobs (${jobs.length})`}>
            {jobs.length === 0 && <Text style={styles.muted}>Not confirmed yet.</Text>}
            {jobs.map((j) => <Text key={j.id} style={styles.kv}>#{j.id} {j.mode} · {j.status} · try {j.attempts}/{j.max_attempts}
              {j.last_error ? ` · ${j.last_error}` : ""}</Text>)}
          </Block>
        </View>
      </View>
      {images.photos.length > 0 && (
        <Block title="Photos">
          <View style={[styles.row, { flexWrap: "wrap" }]}>
            {images.photos.map((u) => <Image key={u} source={{ uri: u }} style={styles.photo} accessibilityLabel="Complaint photo" />)}
          </View>
        </Block>
      )}
      {images.screenshot && (
        <Block title="Dry-run screenshot (stopped before the OTP step, nothing submitted)">
          <Image source={{ uri: images.screenshot }} style={styles.screenshot} resizeMode="contain" accessibilityLabel="Filled portal form" />
        </Block>
      )}
    </View>
  );
}

function Users({ rows, complaints }: { rows: AdminProfile[]; complaints: AdminComplaint[] }) {
  return (
    <Table
      head={["User", "Name", "Mobile", "Email", "City", "Lang", "Consent", "Joined", "Complaints"]}
      rows={rows.map((p) => [short(p.id), p.full_name ?? "—", p.mobile ?? "—", p.email ?? "—", p.city ?? "—", p.language,
        p.consent_at ? when(p.consent_at) : "no", when(p.created_at), String(complaints.filter((c) => c.user_id === p.id).length)])}
    />
  );
}

function Jobs({ rows, complaints }: { rows: AdminJob[]; complaints: AdminComplaint[] }) {
  const summary = new Map(complaints.map((c) => [c.id, c.summary]));
  return (
    <Table
      head={["Job", "Complaint", "Mode", "Status", "Tries", "Worker", "Last error", "Screenshot", "Updated"]}
      rows={rows.map((j) => [`#${j.id}`, summary.get(j.complaint_id) ?? short(j.complaint_id), j.mode, j.status,
        `${j.attempts}/${j.max_attempts}`, j.worker_id ?? "—", j.last_error ?? "—", j.screenshot_path ? "yes" : "—", when(j.updated_at)])}
    />
  );
}

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  if (rows.length === 0) return <Text style={styles.muted}>Nothing yet.</Text>;
  return (
    <ScrollView horizontal style={styles.tableWrap}>
      <View>
        {[head, ...rows].map((r, i) => (
          <View key={i} style={[styles.tr, i === 0 && styles.th]}>
            {r.map((cell, k) => <Text key={k} style={[styles.td, i === 0 && styles.thText]}>{cell}</Text>)}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return <View style={styles.block}><Heading level={2} token="label" style={styles.blockTitle}>{title}</Heading>{children}</View>;
}

function Button({ label, onPress, disabled, kind = "primary" }: { label: string; onPress: () => void; disabled?: boolean; kind?: "primary" | "secondary" }) {
  return <KitButton label={label} onPress={onPress} disabled={disabled} variant={kind} />;
}

const Center = ({ children }: { children: React.ReactNode }) => <View style={styles.center}>{children}</View>;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tokens.paper },
  page: { padding: spacing[6], maxWidth: 1200, width: "100%", alignSelf: "center" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: tokens.paper, padding: spacing[4] },
  card: { backgroundColor: tokens.surface, borderRadius: radii.sheet, borderWidth: 1, borderColor: tokens.rule, padding: spacing[6], gap: spacing[2] },
  brand: { color: tokens.primary, fontSize: fonts.h2.fontSize, fontWeight: "800" },
  h2: { color: tokens.ink, fontSize: fonts.h2.fontSize, fontWeight: "700" },
  label: { color: tokens.muted, fontSize: fonts.caption.fontSize, fontWeight: "600", marginTop: spacing[2] },
  input: { borderWidth: 1.5, borderColor: tokens.edge, minHeight: hit.visual, borderRadius: radii.field, backgroundColor: tokens.surface, padding: spacing[3],
    fontSize: fonts.body.fontSize, color: tokens.ink, marginTop: spacing[1] },
  error: { color: tokens.danger, marginVertical: spacing[2] },
  muted: { color: tokens.muted, fontSize: fonts.caption.fontSize },
  text: { color: tokens.ink, fontSize: fonts.body.fontSize, lineHeight: 22 },
  link: { color: tokens.primary, fontWeight: "600", marginVertical: spacing[1] },
  row: { flexDirection: "row", gap: spacing[2], alignItems: "center" },
  topbar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: spacing[3], marginBottom: spacing[4] },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: spacing[3], marginBottom: spacing[4] },
  stat: { flexGrow: 1, minWidth: 150, backgroundColor: tokens.surface, borderRadius: radii.card, borderWidth: 1, borderColor: tokens.rule, padding: spacing[4] },
  statN: { color: tokens.ink, fontSize: fonts.h1.fontSize, fontWeight: "800" },
  tabs: { flexDirection: "row", borderBottomWidth: 1, borderColor: tokens.rule, marginBottom: spacing[4], flexWrap: "wrap" },
  tab: { minHeight: hit.floor, justifyContent: "center", paddingVertical: spacing[3], paddingHorizontal: spacing[4], borderBottomWidth: 3, borderColor: "transparent" },
  tabOn: { borderColor: tokens.primary },
  tabText: { color: tokens.muted, fontWeight: "600" },
  tabTextOn: { color: tokens.ink },
  filter: { minHeight: hit.floor, justifyContent: "center", paddingHorizontal: spacing[3], paddingVertical: spacing[2], borderRadius: radii.pill, borderWidth: 1, borderColor: tokens.primary },
  filterOn: { backgroundColor: tokens.primary },
  filterText: { color: tokens.primary, fontWeight: "600", fontSize: fonts.caption.fontSize },
  item: { backgroundColor: tokens.surface, borderRadius: radii.card, borderWidth: 1, borderColor: tokens.rule, marginBottom: spacing[2] },
  itemHead: { flexDirection: "row", gap: spacing[3], alignItems: "center", padding: spacing[4] },
  itemTitle: { color: tokens.ink, fontSize: fonts.body.fontSize, fontWeight: "700", marginBottom: 2 },
  detail: { borderTopWidth: 1, borderColor: tokens.rule, padding: spacing[4], gap: spacing[3] },
  cols: { flexDirection: "row", flexWrap: "wrap", gap: spacing[3] },
  col: { flex: 1, minWidth: 300, gap: spacing[3] },
  block: { backgroundColor: tokens.paper, borderRadius: radii.field, padding: spacing[3] },
  blockTitle: { color: tokens.muted, fontSize: fonts.caption.fontSize, fontWeight: "700", marginBottom: spacing[2] },
  kv: { color: tokens.ink, fontSize: fonts.caption.fontSize, lineHeight: 20 },
  k: { color: tokens.muted, fontWeight: "600" },
  photo: { width: 140, height: 140, borderRadius: radii.field },
  screenshot: { width: "100%", height: 520, borderRadius: radii.field, backgroundColor: tokens.surface },
  tableWrap: { backgroundColor: tokens.surface, borderRadius: radii.card, borderWidth: 1, borderColor: tokens.edge },
  tr: { flexDirection: "row", borderBottomWidth: 1, borderColor: tokens.rule },
  th: { backgroundColor: tokens.paper },
  td: { width: 150, padding: spacing[3], color: tokens.ink, fontSize: fonts.caption.fontSize },
  thText: { color: tokens.muted, fontWeight: "700" },
  primary: { minHeight: 44, paddingHorizontal: spacing[4], borderRadius: radii.card, backgroundColor: tokens.primary, alignItems: "center", justifyContent: "center", marginTop: spacing[3] },
  primaryText: { color: tokens.onPrimary, fontWeight: "700" },
  secondary: { minHeight: 40, paddingHorizontal: spacing[4], borderRadius: radii.card, borderWidth: 1, borderColor: tokens.primary, alignItems: "center", justifyContent: "center" },
  secondaryText: { color: tokens.primary, fontWeight: "700" },
});
