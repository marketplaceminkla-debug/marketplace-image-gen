"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { Radio, Plus, Trash2, Loader2, Send, Copy, Check, X, FileSpreadsheet } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { listStoreAccounts, storeLabelWithCategory, formatIDR } from "@/lib/reporting";
import {
  LiveSession, LiveStoreResult, LiveReport, emptySession, emptyStoreResult,
  getLiveReport, listRecentLiveReports, saveLiveReport, buildLiveWaMessage,
  sessionHours, liveTotals, fmtHours, LIVE_HOSTS, listLiveReportsForMonth, liveExportRows,
} from "@/lib/liveReports";

const INPUT = "w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-brand";

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

export default function LiveReportPanel() {
  const { profile } = useAuth();

  const [date, setDate] = useState(todayISO());
  const [hostName, setHostName] = useState(LIVE_HOSTS[0]);
  const [exportMonth, setExportMonth] = useState(todayISO().slice(0, 7));
  const [exporting, setExporting] = useState(false);
  const [sessions, setSessions] = useState<LiveSession[]>([emptySession()]);
  const [storeOptions, setStoreOptions] = useState<string[]>([]);
  const [recent, setRecent] = useState<LiveReport[]>([]);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showWa, setShowWa] = useState(false);
  const [waText, setWaText] = useState("");
  const [copied, setCopied] = useState(false);

  // If the logged-in account is one of the hosts, pick them by default.
  useEffect(() => {
    const me = LIVE_HOSTS.find((h) => h.toLowerCase() === (profile?.full_name ?? "").trim().toLowerCase());
    if (me) setHostName(me);
  }, [profile]);

  useEffect(() => {
    listStoreAccounts().then((stores) => {
      const names: string[] = [];
      stores
        .filter((s) => s.name !== "ALL STORES")
        .forEach((s) => { const n = storeLabelWithCategory(s); if (!names.includes(n)) names.push(n); });
      setStoreOptions(names);
    });
    listRecentLiveReports().then(setRecent);
  }, []);

  const load = useCallback(async () => {
    if (!date || !hostName) return;
    setLoading(true);
    setError(null);
    const { report, error: err } = await getLiveReport(date, hostName);
    if (err) setError(missingTableHint(err));
    setSessions(report?.sessions?.length ? report.sessions : [emptySession()]);
    setLoading(false);
  }, [date, hostName]);

  useEffect(() => { load(); }, [load]);

  // ── Session / store / deal editing ──
  function updateSession(i: number, patch: Partial<LiveSession>) {
    setSessions((arr) => arr.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));
  }
  function addSession() { setSessions((arr) => [...arr, emptySession()]); }
  function removeSession(i: number) { setSessions((arr) => (arr.length > 1 ? arr.filter((_, idx) => idx !== i) : [emptySession()])); }

  function updateStore(i: number, k: number, patch: Partial<LiveStoreResult>) {
    setSessions((arr) => arr.map((s, idx) => idx !== i ? s : {
      ...s, stores: s.stores.map((x, kk) => (kk === k ? { ...x, ...patch } : x)),
    }));
  }
  function addStore(i: number) {
    setSessions((arr) => arr.map((s, idx) => (idx === i ? { ...s, stores: [...s.stores, emptyStoreResult()] } : s)));
  }
  function removeStore(i: number, k: number) {
    setSessions((arr) => arr.map((s, idx) => (idx === i ? { ...s, stores: s.stores.filter((_, kk) => kk !== k) } : s)));
  }
  function addDeal(i: number, k: number) {
    updateStore(i, k, { deals: [...sessions[i].stores[k].deals, { name: "", qty: 1 }] });
  }
  function updateDeal(i: number, k: number, j: number, patch: Partial<{ name: string; qty: number }>) {
    updateStore(i, k, { deals: sessions[i].stores[k].deals.map((d, idx) => (idx === j ? { ...d, ...patch } : d)) });
  }
  function removeDeal(i: number, k: number, j: number) {
    updateStore(i, k, { deals: sessions[i].stores[k].deals.filter((_, idx) => idx !== j) });
  }

  const totals = useMemo(() => liveTotals(sessions), [sessions]);

  async function handleSave(): Promise<boolean> {
    if (!hostName.trim()) { setError("Isi nama host dulu."); return false; }
    if (!sessions.some((s) => s.stores.some((x) => x.store.trim()))) { setError("Isi minimal satu toko yang di-live."); return false; }
    setSaving(true);
    setError(null);
    const cleaned = sessions
      .map((s) => ({
        ...s,
        stores: s.stores
          .filter((x) => x.store.trim())
          .map((x) => ({ ...x, deals: x.deals.filter((d) => d.name.trim()) })),
      }))
      .filter((s) => s.stores.length);
    const { error: err } = await saveLiveReport(date, hostName.trim(), cleaned, profile?.id ?? null);
    setSaving(false);
    if (err) { setError(missingTableHint(err)); return false; }
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
    listRecentLiveReports().then(setRecent);
    return true;
  }

  async function handleGenerate() {
    if (!(await handleSave())) return;
    setWaText(buildLiveWaMessage(date, hostName.trim(), sessions));
    setShowWa(true);
    setCopied(false);
  }

  async function handleExport() {
    setExporting(true);
    setError(null);
    const reports = await listLiveReportsForMonth(exportMonth);
    const rows = liveExportRows(reports);
    if (!rows.length) { setError(`Belum ada report live di bulan ${exportMonth}.`); setExporting(false); return; }
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.json_to_sheet(rows);
    ws["!cols"] = [
      { wch: 12 }, { wch: 10 }, { wch: 6 }, { wch: 10 }, { wch: 11 }, { wch: 12 },
      { wch: 22 }, { wch: 15 }, { wch: 13 }, { wch: 45 }, { wch: 40 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Report Live");
    XLSX.writeFile(wb, `report-live-${exportMonth}.xlsx`);
    setExporting(false);
  }

  async function handleCopy() {
    await navigator.clipboard.writeText(waText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="h-full overflow-y-auto scrollbar-thin">
      <div className="px-6 md:px-10 py-6 md:py-8 max-w-3xl">
        <div className="flex items-start gap-4 mb-6">
          <div className="w-12 h-12 rounded-xl bg-brand-light flex items-center justify-center shrink-0 border border-brand-muted">
            <Radio size={24} className="text-brand-hover" />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-slate-900">Report Live</h1>
            <p className="text-sm text-slate-500 mt-1">Satu sesi live = jam tayang yang sama di beberapa toko sekaligus. Isi jamnya sekali, lalu hasil tiap toko (GMV, order, barang deal, barang yang dicari).</p>
          </div>
        </div>

        {error && <p className="text-xs text-danger bg-danger-light rounded-lg px-3 py-2 mb-4">{error}</p>}

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 mb-4 grid grid-cols-1 md:grid-cols-2 gap-3">
          <Labeled label="Nama Host">
            <select value={hostName} onChange={(e) => setHostName(e.target.value)} className={INPUT}>
              {LIVE_HOSTS.map((h) => <option key={h} value={h}>{h}</option>)}
            </select>
          </Labeled>
          <Labeled label="Tanggal">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={INPUT} />
          </Labeled>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 text-slate-500 text-sm py-8 justify-center">
            <Loader2 size={15} className="animate-spin" /> Memuat…
          </div>
        ) : (
          <>
            {sessions.map((s, i) => {
              const hrs = sessionHours(s);
              return (
                <div key={i} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 mb-4">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Sesi Live {sessions.length > 1 ? `#${i + 1}` : ""}</h3>
                    <button onClick={() => removeSession(i)} className="text-slate-300 hover:text-danger" title="Hapus sesi ini">
                      <Trash2 size={15} />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-3 mb-4">
                    <Labeled label="Jam mulai">
                      <input type="time" value={s.start} onChange={(e) => updateSession(i, { start: e.target.value })} className={INPUT} />
                    </Labeled>
                    <Labeled label="Jam selesai">
                      <input type="time" value={s.end} onChange={(e) => updateSession(i, { end: e.target.value })} className={INPUT} />
                    </Labeled>
                    <Labeled label="Durasi">
                      <div className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900">{hrs > 0 ? fmtHours(hrs) : "–"}</div>
                    </Labeled>
                  </div>

                  <div className="space-y-3">
                    {s.stores.map((x, k) => (
                      <div key={k} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                        <div className="flex gap-2 items-end mb-2">
                          <div className="flex-1">
                            <Labeled label="Toko">
                              <input list="live-store-options" value={x.store} onChange={(e) => updateStore(i, k, { store: e.target.value })}
                                placeholder="Nama toko" className={INPUT + " font-semibold"} />
                            </Labeled>
                          </div>
                          <button onClick={() => removeStore(i, k)} className="shrink-0 mb-1 text-slate-300 hover:text-danger" title="Hapus toko ini dari sesi">
                            <X size={16} />
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <Labeled label="GMV (Rp)">
                            <input type="number" min={0} value={x.gmv || ""} onChange={(e) => updateStore(i, k, { gmv: parseInt(e.target.value) || 0 })} placeholder="0" className={INPUT} />
                            {x.gmv > 0 && <p className="text-[11px] text-slate-400 mt-1 text-right">{formatIDR(x.gmv)}</p>}
                          </Labeled>
                          <Labeled label="Jumlah Order">
                            <input type="number" min={0} value={x.orders || ""} onChange={(e) => updateStore(i, k, { orders: parseInt(e.target.value) || 0 })} placeholder="0" className={INPUT} />
                          </Labeled>
                        </div>

                        <div className="mt-2">
                          <label className="text-[11px] text-slate-500">Barang yang deal</label>
                          <div className="mt-1 space-y-1.5">
                            {x.deals.map((d, j) => (
                              <div key={j} className="flex gap-1.5">
                                <input value={d.name} onChange={(e) => updateDeal(i, k, j, { name: e.target.value })} placeholder={`Nama barang ${j + 1}`} className={INPUT} />
                                <input
                                  type="number" min={1} value={d.qty} title="Jumlah (qty)"
                                  onChange={(e) => updateDeal(i, k, j, { qty: Math.max(1, parseInt(e.target.value) || 1) })}
                                  className="shrink-0 w-16 px-2 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 text-center focus:outline-none focus:border-brand"
                                />
                                <button onClick={() => removeDeal(i, k, j)} className="shrink-0 w-9 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-danger flex items-center justify-center">
                                  <X size={15} />
                                </button>
                              </div>
                            ))}
                            <button onClick={() => addDeal(i, k)} className="inline-flex items-center gap-1 text-xs font-medium text-brand-hover hover:underline">
                              <Plus size={13} /> Tambah barang
                            </button>
                          </div>
                        </div>

                        <div className="mt-2">
                          <Labeled label="Dicari user tapi tidak ada di etalase (satu per baris)">
                            <textarea value={x.missing} onChange={(e) => updateStore(i, k, { missing: e.target.value })} rows={2}
                              placeholder="Kosongkan jika tidak ada" className={INPUT + " resize-y"} />
                          </Labeled>
                        </div>
                      </div>
                    ))}
                    <button onClick={() => addStore(i)} className="inline-flex items-center gap-1 text-xs font-medium text-brand-hover hover:underline">
                      <Plus size={13} /> Tambah toko di sesi ini
                    </button>
                  </div>
                </div>
              );
            })}

            <datalist id="live-store-options">
              {storeOptions.map((n) => <option key={n} value={n} />)}
            </datalist>

            <button onClick={addSession}
              className="w-full py-2.5 rounded-xl border border-dashed border-slate-300 text-slate-500 hover:text-brand-hover hover:border-brand text-sm font-medium flex items-center justify-center gap-1.5 mb-4">
              <Plus size={15} /> Tambah sesi live lain (jam berbeda)
            </button>

            <div className="grid grid-cols-3 gap-2 mb-4">
              <Stat label="Total Durasi" value={fmtHours(totals.hours)} />
              <Stat label="Total GMV" value={formatIDR(totals.gmv)} />
              <Stat label="Total Order" value={String(totals.orders)} />
            </div>

            <div className="flex gap-2 mb-6">
              <button onClick={handleSave} disabled={saving}
                className="btn-bounce flex-1 py-2.5 rounded-xl bg-brand hover:bg-brand-hover text-slate-900 font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60">
                {saving ? <Loader2 size={15} className="animate-spin" /> : saved ? <Check size={15} /> : null}
                {saved ? "Tersimpan!" : "Simpan Report"}
              </button>
              <button onClick={handleGenerate} disabled={saving}
                className="btn-bounce flex-1 py-2.5 rounded-xl bg-success text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60">
                <Send size={15} /> Generate Report WA
              </button>
            </div>
          </>
        )}

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 mb-4">
          <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Export data live per bulan</h3>
          <div className="flex gap-2 items-center">
            <input type="month" value={exportMonth} onChange={(e) => setExportMonth(e.target.value)} className={INPUT + " max-w-[180px]"} />
            <button onClick={handleExport} disabled={exporting || !exportMonth}
              className="btn-bounce inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:border-brand disabled:opacity-50">
              {exporting ? <Loader2 size={15} className="animate-spin" /> : <FileSpreadsheet size={15} className="text-success" />} Export Excel
            </button>
          </div>
          <p className="text-[11px] text-slate-400 mt-2">Satu baris per toko per sesi: tanggal, host, jam, durasi, toko, GMV, order, barang deal, barang yang dicari.</p>
        </div>

        {recent.length > 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 mb-4">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Report terakhir</h3>
            <div className="space-y-1">
              {recent.map((r) => {
                const t = liveTotals(r.sessions ?? []);
                return (
                  <button key={r.id} onClick={() => { setDate(r.report_date); setHostName(r.host_name); }}
                    className="w-full flex items-center justify-between gap-2 text-left text-sm rounded-lg px-3 py-2 hover:bg-slate-50">
                    <span className="text-slate-700">{r.report_date} · {r.host_name}</span>
                    <span className="text-xs text-slate-500">{fmtHours(t.hours)} · {formatIDR(t.gmv)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {showWa && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h2 className="font-bold text-slate-900">Report Live — {hostName}</h2>
              <button onClick={() => setShowWa(false)} className="text-slate-400 hover:text-slate-700"><X size={18} /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <textarea readOnly value={waText}
                className="w-full h-80 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-sm font-mono text-slate-800 resize-none focus:outline-none" />
            </div>
            <div className="px-4 pb-4 flex gap-2">
              <button onClick={handleCopy}
                className="flex-1 py-2.5 rounded-xl bg-brand hover:bg-brand-hover text-slate-900 font-semibold text-sm flex items-center justify-center gap-2">
                {copied ? <Check size={15} /> : <Copy size={15} />}
                {copied ? "Tersalin!" : "Salin Teks"}
              </button>
              <a href={`https://wa.me/?text=${encodeURIComponent(waText)}`} target="_blank" rel="noopener noreferrer"
                className="px-4 py-2.5 rounded-xl bg-success text-white font-semibold text-sm flex items-center gap-2">
                <Send size={15} /> Kirim WA
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function missingTableHint(err: string): string {
  return /live_reports|relation|schema cache/i.test(err)
    ? "Database belum disiapkan untuk Report Live. Jalankan file supabase-live-reports.sql di Supabase SQL Editor dulu."
    : err;
}

function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-[11px] text-slate-500">{label}</label>
      <div className="mt-1">{children}</div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-center">
      <p className="text-[11px] text-slate-500 mb-0.5">{label}</p>
      <p className="text-sm font-bold text-slate-900">{value}</p>
    </div>
  );
}
