import { supabase } from "./supabase";
import { formatIDR } from "./reporting";

export interface LiveDeal {
  name: string;
  qty: number;
}

/** Results of one store (one device) during a live session. */
export interface LiveStoreResult {
  store: string;          // store name as shown in the report
  gmv: number;            // GMV during the live (Rp)
  orders: number;         // orders during the live
  deals: LiveDeal[];      // items sold during the live
  missing: string;        // items viewers asked for that aren't in the etalase, one per line
}

/** One live session: hosts go live on several stores at once (one device
 *  per store), so the time is shared and the results are per store. */
export interface LiveSession {
  start: string;          // "19:00"
  end: string;            // "21:30"
  stores: LiveStoreResult[];
}

export interface LiveReport {
  id: string;
  report_date: string;
  host_name: string;
  sessions: LiveSession[];
  created_by: string | null;
  updated_at: string;
}

/** Live hosts — picked from a list so the name is always spelled the same
 *  (monthly exports group by it). Add new hosts here. */
export const LIVE_HOSTS = ["Cindy", "Ersa"];

/** Stores the hosts usually go live on at the same time. */
export const DEFAULT_LIVE_STORES = ["SHOPEE KLA", "TIKTOK TOKPED KLA", "GADGET KLIK"];

export function emptyStoreResult(store = ""): LiveStoreResult {
  return { store, gmv: 0, orders: 0, deals: [], missing: "" };
}

export function emptySession(): LiveSession {
  return { start: "", end: "", stores: DEFAULT_LIVE_STORES.map((s) => emptyStoreResult(s)) };
}

/** Hours between two "HH:MM" times (crossing midnight is allowed); 0 if incomplete. */
export function sessionHours(s: LiveSession): number {
  const toMin = (t: string) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(t || "");
    return m ? parseInt(m[1]) * 60 + parseInt(m[2]) : null;
  };
  const a = toMin(s.start), b = toMin(s.end);
  if (a === null || b === null) return 0;
  const diff = b >= a ? b - a : b + 24 * 60 - a;
  return Math.round((diff / 60) * 100) / 100;
}

/** Reports saved with the first version (one store per session) → new shape. */
function normalizeSessions(raw: unknown): LiveSession[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((s: Record<string, unknown>) => {
    if (Array.isArray(s.stores)) return s as unknown as LiveSession;
    return {
      start: "", end: "",
      stores: [{
        store: String(s.store ?? ""), gmv: Number(s.gmv) || 0, orders: Number(s.orders) || 0,
        deals: (s.deals as LiveDeal[]) ?? [], missing: String(s.missing ?? ""),
      }],
    };
  });
}

export async function getLiveReport(date: string, hostName: string): Promise<{ report: LiveReport | null; error: string | null }> {
  const { data, error } = await supabase
    .from("live_reports")
    .select("*")
    .eq("report_date", date)
    .eq("host_name", hostName)
    .maybeSingle();
  const report = data ? { ...(data as LiveReport), sessions: normalizeSessions((data as LiveReport).sessions) } : null;
  return { report, error: error ? error.message : null };
}

/** Recent reports (newest first), for the history list. */
export async function listRecentLiveReports(limit = 15): Promise<LiveReport[]> {
  const { data } = await supabase
    .from("live_reports")
    .select("*")
    .order("report_date", { ascending: false })
    .order("host_name")
    .limit(limit);
  return ((data as LiveReport[]) ?? []).map((r) => ({ ...r, sessions: normalizeSessions(r.sessions) }));
}

/** All reports in one month ("YYYY-MM"), oldest first — for the Excel export. */
export async function listLiveReportsForMonth(month: string): Promise<LiveReport[]> {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  const { data } = await supabase
    .from("live_reports")
    .select("*")
    .gte("report_date", `${month}-01`)
    .lte("report_date", `${month}-${String(last).padStart(2, "0")}`)
    .order("report_date")
    .order("host_name");
  return ((data as LiveReport[]) ?? []).map((r) => ({ ...r, sessions: normalizeSessions(r.sessions) }));
}

/** One row per store per session — the shape of the monthly Excel export. */
export function liveExportRows(reports: LiveReport[]): Record<string, string | number>[] {
  const rows: Record<string, string | number>[] = [];
  for (const r of reports) {
    r.sessions.forEach((s, i) => {
      for (const x of s.stores) {
        rows.push({
          "Tanggal": r.report_date,
          "Host": r.host_name,
          "Sesi": i + 1,
          "Jam Mulai": s.start || "",
          "Jam Selesai": s.end || "",
          "Durasi (jam)": sessionHours(s),
          "Toko": x.store,
          "GMV (Rp)": x.gmv || 0,
          "Jumlah Order": x.orders || 0,
          "Barang Deal": x.deals.map((d) => `${d.qty}x ${d.name}`).join(", "),
          "Dicari tapi Tidak Ada": x.missing.split("\n").map((l) => l.trim()).filter(Boolean).join(", "),
        });
      }
    });
  }
  return rows;
}

export async function saveLiveReport(
  date: string, hostName: string, sessions: LiveSession[], createdBy: string | null
): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from("live_reports")
    .upsert(
      { report_date: date, host_name: hostName, sessions, created_by: createdBy, updated_at: new Date().toISOString() },
      { onConflict: "report_date,host_name" }
    );
  return { error: error ? error.message : null };
}

export function liveTotals(sessions: LiveSession[]) {
  const all = sessions.flatMap((s) => s.stores.filter((x) => x.store.trim()));
  return {
    hours: Math.round(sessions.reduce((t, s) => t + sessionHours(s), 0) * 100) / 100,
    gmv: all.reduce((t, x) => t + (x.gmv || 0), 0),
    orders: all.reduce((t, x) => t + (x.orders || 0), 0),
  };
}

export function fmtHours(h: number): string {
  return `${String(Math.round(h * 100) / 100).replace(".", ",")} jam`;
}

/** WA text for a host's daily live report. */
export function buildLiveWaMessage(date: string, hostName: string, sessions: LiveSession[]): string {
  const [y, m, d] = date.split("-");
  const used = sessions.filter((s) => s.stores.some((x) => x.store.trim()));
  const totals = liveTotals(used);

  // Per-store totals across all sessions of the day.
  const perStore = new Map<string, { gmv: number; orders: number }>();
  used.forEach((s) => s.stores.filter((x) => x.store.trim()).forEach((x) => {
    const cur = perStore.get(x.store.trim()) ?? { gmv: 0, orders: 0 };
    perStore.set(x.store.trim(), { gmv: cur.gmv + (x.gmv || 0), orders: cur.orders + (x.orders || 0) });
  }));
  const storeSummary = Array.from(perStore.entries())
    .map(([name, v]) => `▪ ${name} : ${formatIDR(v.gmv)} (${v.orders} order)`)
    .join("\n");

  const sessionBlocks = used.map((s, i) => {
    const time = s.start && s.end ? `${s.start.replace(":", ".")}–${s.end.replace(":", ".")}, ` : "";
    const head = `Sesi Live ${used.length > 1 ? i + 1 + " " : ""}(${time}${fmtHours(sessionHours(s))})`;
    const stores = s.stores.filter((x) => x.store.trim()).map((x) => {
      const deals = x.deals.filter((dl) => dl.name.trim());
      const dealLines = deals.length ? deals.map((dl) => `${dl.qty} unit\t${dl.name.trim()}`).join("\n") : "-";
      const missing = x.missing.split("\n").map((l) => l.trim()).filter(Boolean);
      const missingLines = missing.length ? missing.map((l, j) => `${j + 1}. ${l}`).join("\n") : "-";
      return (
        `▪ ${x.store.trim()}\n` +
        `GMV : ${formatIDR(x.gmv || 0)} | Order : ${x.orders || 0}\n` +
        `Deal :\n${dealLines}\n` +
        `Dicari tapi tidak ada di etalase :\n${missingLines}`
      );
    });
    return `${head}\n\n${stores.join("\n\n")}`;
  });

  return (
    `Report Live ${hostName} ${d}/${m}/${y}\n\n` +
    `Total Durasi Live : ${fmtHours(totals.hours)}\n` +
    `Total GMV : ${formatIDR(totals.gmv)}\n` +
    `Total Order : ${totals.orders}\n` +
    (storeSummary ? `\nPer Toko :\n${storeSummary}\n` : "") +
    `\n` +
    (sessionBlocks.length ? sessionBlocks.join(`\n\n${"─".repeat(20)}\n\n`) : "Belum ada sesi live.")
  );
}
