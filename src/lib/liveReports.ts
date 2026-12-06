import { supabase } from "./supabase";
import { formatIDR } from "./reporting";

export interface LiveDeal {
  name: string;
  qty: number;
}

/** One live session on one store during the day. */
export interface LiveSession {
  store: string;          // store name as shown in the report
  hours: number;          // live duration in hours (e.g. 2.5)
  gmv: number;            // GMV during the live (Rp)
  orders: number;         // orders during the live
  deals: LiveDeal[];      // items sold during the live
  missing: string;        // items viewers asked for that aren't in the etalase, one per line
}

export interface LiveReport {
  id: string;
  report_date: string;
  host_name: string;
  sessions: LiveSession[];
  created_by: string | null;
  updated_at: string;
}

export function emptySession(store = ""): LiveSession {
  return { store, hours: 0, gmv: 0, orders: 0, deals: [], missing: "" };
}

export async function getLiveReport(date: string, hostName: string): Promise<{ report: LiveReport | null; error: string | null }> {
  const { data, error } = await supabase
    .from("live_reports")
    .select("*")
    .eq("report_date", date)
    .eq("host_name", hostName)
    .maybeSingle();
  return { report: (data as LiveReport | null) ?? null, error: error ? error.message : null };
}

/** Recent reports (newest first), for the history list. */
export async function listRecentLiveReports(limit = 15): Promise<LiveReport[]> {
  const { data } = await supabase
    .from("live_reports")
    .select("*")
    .order("report_date", { ascending: false })
    .order("host_name")
    .limit(limit);
  return (data as LiveReport[]) ?? [];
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

function fmtHours(h: number): string {
  return `${String(Math.round(h * 100) / 100).replace(".", ",")} jam`;
}

/** WA text for a host's daily live report. */
export function buildLiveWaMessage(date: string, hostName: string, sessions: LiveSession[]): string {
  const [y, m, d] = date.split("-");
  const used = sessions.filter((s) => s.store.trim());
  const totalHours = used.reduce((t, s) => t + (s.hours || 0), 0);
  const totalGmv = used.reduce((t, s) => t + (s.gmv || 0), 0);
  const totalOrders = used.reduce((t, s) => t + (s.orders || 0), 0);

  const blocks = used.map((s, i) => {
    const deals = s.deals.filter((x) => x.name.trim());
    const dealLines = deals.length ? deals.map((x) => `${x.qty} unit\t${x.name.trim()}`).join("\n") : "-";
    const missing = s.missing.split("\n").map((l) => l.trim()).filter(Boolean);
    const missingLines = missing.length ? missing.map((l, j) => `${j + 1}. ${l}`).join("\n") : "-";
    return (
      `${i + 1}. Live ${s.store.trim()}\n` +
      `Durasi Live : ${fmtHours(s.hours || 0)}\n` +
      `GMV : ${formatIDR(s.gmv || 0)}\n` +
      `Jumlah Order : ${s.orders || 0}\n` +
      `Deal Barang :\n${dealLines}\n` +
      `Dicari User tapi Tidak Ada di Etalase :\n${missingLines}`
    );
  });

  return (
    `Report Live ${hostName} ${d}/${m}/${y}\n\n` +
    `Total Live : ${used.length} toko · ${fmtHours(totalHours)}\n` +
    `Total GMV : ${formatIDR(totalGmv)}\n` +
    `Total Order : ${totalOrders}\n\n` +
    (blocks.length ? blocks.join("\n\n") : "Belum ada sesi live.")
  );
}
