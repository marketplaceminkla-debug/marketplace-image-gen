"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import {
  FileText, Plus, Trash2, Loader2, Send, Copy, Check,
  CheckCircle2, Circle, RefreshCw, X, Zap, Pencil,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import {
  StoreAccount, DailySalesReport, PendingItem,
  listStoreAccounts, getDailyReport, upsertDailyReport,
  listPendingItemsForStores, addPendingItem, updatePendingItem, updatePendingStatus, deletePendingItem,
  getMonthlyTarget, setMonthlyTarget,
  formatIDR, buildPicWaMessage, getOpsAutoData, OpsAutoData, storeLabelWithCategory,
} from "@/lib/reporting";
import { getAutoReportDataForStores, AutoReportData } from "@/lib/warehouse";

const INPUT = "w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-brand";

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

export default function ReportHarianPanel() {
  const { profile } = useAuth();

  const [stores, setStores] = useState<StoreAccount[]>([]);
  const [picName, setPicName] = useState("");
  const [date, setDate] = useState(todayISO());

  // Unique PIC names from stores (sorted)
  const picNames = useMemo(() => {
    const seen: Record<string, true> = {};
    const names: string[] = [];
    stores.forEach((s) => { if (!seen[s.pic_name]) { seen[s.pic_name] = true; names.push(s.pic_name); } });
    return names.sort();
  }, [stores]);
  // All stores for selected PIC
  const picStores = useMemo(() => stores.filter((s) => s.pic_name === picName), [stores, picName]);
  // Use first store as representative for saving manual report
  const primaryStoreId = picStores[0]?.id ?? "";
  // All store IDs for the selected PIC
  const picStoreIds = useMemo(() => picStores.map((s) => s.id), [picStores]);

  const [autoData, setAutoData] = useState<AutoReportData | null>(null);
  const [loadingAuto, setLoadingAuto] = useState(false);

  const [report, setReport] = useState<DailySalesReport | null>(null);
  const [pendingItems, setPendingItems] = useState<PendingItem[]>([]);
  const [target, setTarget] = useState(0);
  const [targetInput, setTargetInput] = useState("");

  const [chatCount, setChatCount] = useState("");
  const [liveRevenue, setLiveRevenue] = useState("");
  const [unitLaptop, setUnitLaptop] = useState("");
  const [unitAksesoris, setUnitAksesoris] = useState("");
  const [videoCount, setVideoCount] = useState("");
  const [opsUnboxing, setOpsUnboxing] = useState("");
  const [opsService, setOpsService] = useState("");
  const [opsCases, setOpsCases] = useState("");
  const [ops, setOps] = useState<OpsAutoData | null>(null);
  const [lossItems, setLossItems] = useState<string[]>([]);
  const [newLossItem, setNewLossItem] = useState("");

  const [newPendingName, setNewPendingName] = useState("");
  const [editingPendingId, setEditingPendingId] = useState<string | null>(null);
  const [editPendingText, setEditPendingText] = useState("");
  const [editingLossIdx, setEditingLossIdx] = useState<number | null>(null);
  const [editLossText, setEditLossText] = useState("");

  const [saving, setSaving] = useState(false);
  const [savingTarget, setSavingTarget] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [showWa, setShowWa] = useState(false);
  const [waText, setWaText] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    listStoreAccounts().then((s) => {
      setStores(s);
      if (s.length > 0) setPicName(s[0].pic_name);
    });
  }, []);

  const loadData = useCallback(async () => {
    if (!picName || !date) return;
    const myStores = stores.filter((s) => s.pic_name === picName);
    const primaryId = myStores[0]?.id ?? "";
    if (!primaryId) return;

    setLoadingAuto(true);
    setError(null);

    const storeIds = myStores.map((s) => s.id);
    const [rep, t, auto, pending, opsData] = await Promise.all([
      getDailyReport(primaryId, date),
      getMonthlyTarget(picName, parseInt(date.split("-")[1]), parseInt(date.split("-")[0])),
      getAutoReportDataForStores(storeIds, date),
      listPendingItemsForStores(storeIds),
      getOpsAutoData(date),
    ]);
    setOps(opsData);

    setTarget(t);
    setTargetInput(t > 0 ? String(t) : "");
    setAutoData(auto);
    setPendingItems(pending);

    if (rep) {
      setReport(rep);
      const str = (v: number | null | undefined) => (v && v > 0 ? String(v) : "");
      setChatCount(str(rep.chat_count));
      setLiveRevenue(str(rep.live_revenue));
      setUnitLaptop(str(rep.unit_laptop));
      setUnitAksesoris(str(rep.unit_aksesoris));
      setVideoCount(str(rep.video_count));
      setOpsUnboxing(str(rep.ops_unboxing_retur));
      setOpsService(str(rep.ops_service_count));
      setOpsCases(rep.ops_cases ?? "");
      setLossItems(rep.loss_notes ? rep.loss_notes.split("\n").filter(Boolean).map((l) => l.replace(/^\d+\.\s*/, "")) : []);
    } else {
      setReport(null);
      setChatCount(""); setLossItems([]);
      setLiveRevenue(""); setUnitLaptop(""); setUnitAksesoris(""); setVideoCount("");
      setOpsUnboxing(""); setOpsService(""); setOpsCases("");
    }
    setLoadingAuto(false);
  }, [picName, date, stores]);

  useEffect(() => { loadData(); }, [loadData]);

  async function handleRefreshAuto() {
    if (!picName || !date) return;
    setLoadingAuto(true);
    const storeIds = stores.filter((s) => s.pic_name === picName).map((s) => s.id);
    const [auto, opsData] = await Promise.all([getAutoReportDataForStores(storeIds, date), getOpsAutoData(date)]);
    setAutoData(auto);
    setOps(opsData);
    setLoadingAuto(false);
  }

  async function handleSaveTarget() {
    if (!picName) return;
    setSavingTarget(true);
    const t = parseInt(targetInput.replace(/\D/g, ""), 10) || 0;
    const { error: err } = await setMonthlyTarget(picName, parseInt(date.split("-")[1]), parseInt(date.split("-")[0]), t);
    setSavingTarget(false);
    if (!err) setTarget(t);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!autoData || !primaryStoreId) return;
    setSaving(true);
    setError(null);

    const { error: err } = await upsertDailyReport(
      primaryStoreId, date,
      {
        revenue_today: autoData.revenue_today,
        revenue_total: autoData.revenue_total,
        revenue_estimate: autoData.revenue_estimate,
        chat_count: num(chatCount),
        kombo_non_garansi: autoData.kombo_non_garansi,
        kombo_garansi: autoData.kombo_garansi,
        loss_notes: lossText || null,
        live_revenue: num(liveRevenue),
        unit_laptop: num(unitLaptop),
        unit_aksesoris: num(unitAksesoris),
        video_count: num(videoCount),
        ops_unboxing_retur: num(opsUnboxing),
        ops_service_count: num(opsService),
        ops_cases: opsCases.trim() || null,
      },
      profile?.id ?? null
    );
    setSaving(false);
    if (err) {
      setError(/column|schema cache/i.test(err)
        ? "Database belum di-update untuk template report baru. Jalankan file supabase-report-template-v2.sql di Supabase SQL Editor dulu."
        : err);
      return;
    }
    const rep = await getDailyReport(primaryStoreId, date);
    setReport(rep);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  async function handleAddPending(e: React.FormEvent) {
    e.preventDefault();
    if (!newPendingName.trim() || !primaryStoreId) return;
    setError(null);
    const { error: err } = await addPendingItem(primaryStoreId, date, newPendingName.trim());
    if (err) { setError(err); return; }
    const updated = await listPendingItemsForStores(picStoreIds);
    setPendingItems(updated);
    setNewPendingName("");
  }

  async function handleTogglePending(item: PendingItem) {
    const next = item.status === "pending" ? "done" : "pending";
    setPendingItems((arr) => arr.map((x) => x.id === item.id ? { ...x, status: next } : x));
    await updatePendingStatus(item.id, next);
  }

  async function handleRemovePending(id: string) {
    setPendingItems((arr) => arr.filter((x) => x.id !== id));
    await deletePendingItem(id);
  }

  function startEditPending(p: PendingItem) {
    setEditingPendingId(p.id);
    setEditPendingText(p.product_name);
  }
  function cancelEditPending() { setEditingPendingId(null); }
  async function saveEditPending(id: string) {
    const v = editPendingText.trim();
    if (!v) return;
    setPendingItems((arr) => arr.map((x) => (x.id === id ? { ...x, product_name: v } : x)));
    setEditingPendingId(null);
    await updatePendingItem(id, v);
  }

  function startEditLoss(i: number) {
    setEditingLossIdx(i);
    setEditLossText(lossItems[i]);
  }
  function cancelEditLoss() { setEditingLossIdx(null); }
  function saveEditLoss(i: number) {
    const v = editLossText.trim();
    if (!v) return;
    setLossItems((arr) => arr.map((x, idx) => (idx === i ? v : x)));
    setEditingLossIdx(null);
  }

  function handleGenerateWA() {
    if (!report || !picName || !autoData) {
      setError("Simpan report dulu sebelum generate WA.");
      return;
    }
    const text = buildPicWaMessage(picName, stores, autoData, ops, openPendingCount, target, date, {
      liveRevenue: num(liveRevenue),
      unitLaptop: num(unitLaptop),
      unitAksesoris: num(unitAksesoris),
      videoCount: num(videoCount),
      lossNotes: lossText,
      opsUnboxingRetur: num(opsUnboxing),
      opsServiceCount: num(opsService),
      opsCases: opsCases.trim(),
    });
    setWaText(text);
    setShowWa(true);
    setCopied(false);
  }

  async function handleCopy() {
    await navigator.clipboard.writeText(waText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const openPendingCount = pendingItems.filter((p) => p.status === "pending").length;

  // WA link to first store's PIC number (same person, all stores)
  const picWa = picStores[0]?.pic_wa ?? null;

  // Loss list, numbered like Pending, stored as a single newline-joined string.
  const lossText = lossItems.length ? lossItems.map((l, i) => `${i + 1}. ${l}`).join("\n") : "";
  function handleAddLossItem() {
    const v = newLossItem.trim();
    if (!v) return;
    setLossItems((arr) => [...arr, v]);
    setNewLossItem("");
  }
  function handleRemoveLossItem(i: number) {
    setLossItems((arr) => arr.filter((_, idx) => idx !== i));
  }

  return (
    <div className="h-full overflow-y-auto scrollbar-thin">
      <div className="px-6 md:px-10 py-6 md:py-8 max-w-3xl">

        {/* Header */}
        <div className="flex items-start gap-4 mb-6">
          <div className="w-12 h-12 rounded-xl bg-brand-light flex items-center justify-center shrink-0 border border-brand-muted">
            <FileText size={24} className="text-brand-hover" />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-slate-900">Report Harian</h1>
            <p className="text-sm text-slate-500 mt-1">Revenue, jumlah orderan & data operasional otomatis dari Multiwarehouse & Retur. Sisanya isi manual.</p>
          </div>
        </div>

        {error && <p className="text-xs text-danger bg-danger-light rounded-lg px-3 py-2 mb-4">{error}</p>}

        {/* PIC + Date */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 mb-4 grid grid-cols-1 md:grid-cols-2 gap-3">
          <Labeled label="PIC">
            <select value={picName} onChange={(e) => setPicName(e.target.value)} className={INPUT}>
              {picNames.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </Labeled>
          <Labeled label="Tanggal">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={INPUT} />
          </Labeled>
          {picStores.length > 0 && (
            <div className="md:col-span-2">
              <p className="text-[11px] text-slate-400">
                Toko: {picStores.map((s) => s.name).join(" · ")}
              </p>
            </div>
          )}
        </div>

        {/* Target Bulanan */}
        <SectionCard title="Target Bulanan">
          <div className="flex gap-2 items-end">
            <div className="flex-1">
              <Labeled label={`Target ${picName} bulan ini`}>
                <input
                  type="number" min={0}
                  value={targetInput}
                  onChange={(e) => setTargetInput(e.target.value)}
                  placeholder="Contoh: 2500000000"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 text-right focus:outline-none focus:border-brand"
                />
                {parseInt(targetInput) > 0 && (
                  <p className="text-[11px] text-slate-400 mt-1 text-right">{formatIDR(parseInt(targetInput))}</p>
                )}
              </Labeled>
            </div>
            <button onClick={handleSaveTarget} disabled={savingTarget}
              className="shrink-0 mb-1 px-3 py-2 rounded-lg bg-slate-100 hover:bg-brand text-slate-700 text-xs font-semibold">
              {savingTarget ? <Loader2 size={13} className="animate-spin" /> : "Simpan"}
            </button>
          </div>
          {target > 0 && (
            <p className="text-xs text-slate-500 mt-1">Target aktif: <span className="font-semibold text-slate-700">{formatIDR(target)}</span></p>
          )}
        </SectionCard>

        {/* AUTO DATA dari Multiwarehouse */}
        <div className="bg-slate-900 rounded-2xl border border-slate-700 shadow-sm p-4 mb-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Zap size={14} className="text-brand" />
              <h3 className="text-xs font-semibold text-brand uppercase tracking-wide">Auto dari Multiwarehouse</h3>
            </div>
            <button onClick={handleRefreshAuto} disabled={loadingAuto}
              className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-white">
              {loadingAuto ? <Loader2 size={11} className="animate-spin" /> : <RefreshCw size={11} />} Refresh
            </button>
          </div>

          {loadingAuto || !autoData ? (
            <div className="flex items-center gap-2 text-slate-400 text-sm py-4 justify-center">
              <Loader2 size={14} className="animate-spin" /> Menghitung dari orderan…
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2 mb-3">
                <AutoCard label="Revenue Hari Ini" value={formatIDR(autoData.revenue_today)} />
                <AutoCard label="Total Bulan Ini" value={formatIDR(autoData.revenue_total)} />
                <AutoCard label="Estimasi Bulan Ini" value={formatIDR(autoData.revenue_estimate)} />
              </div>

              {target > 0 && autoData.revenue_total > 0 && (
                <div className="mb-3">
                  <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                    <span>Progress ke target</span>
                    <span className="font-semibold">{Math.min(100, (autoData.revenue_total / target * 100)).toFixed(1)}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, autoData.revenue_total / target * 100)}%` }} />
                  </div>
                </div>
              )}

              {autoData.by_store && autoData.by_store.length > 1 && (
                <div className="mb-3 rounded-xl border border-slate-700 overflow-hidden">
                  <p className="text-[11px] text-slate-400 font-medium px-3 pt-2 pb-1">Rincian per toko</p>
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-slate-400">
                        <th className="text-left font-medium px-3 py-1">Toko</th>
                        <th className="text-right font-medium px-2 py-1">Hari ini</th>
                        <th className="text-right font-medium px-2 py-1">Order</th>
                        <th className="text-right font-medium px-3 py-1">Total bulan ini</th>
                      </tr>
                    </thead>
                    <tbody>
                      {autoData.by_store.map((b) => {
                        const s = picStores.find((x) => x.id === b.store_account_id);
                        return (
                          <tr key={b.store_account_id} className="border-t border-slate-700 text-slate-200">
                            <td className="px-3 py-1.5">{s ? storeLabelWithCategory(s) : "-"}</td>
                            <td className="px-2 py-1.5 text-right font-semibold text-white">{formatIDR(b.revenue_today)}</td>
                            <td className="px-2 py-1.5 text-right">{b.order_count}</td>
                            <td className="px-3 py-1.5 text-right">{formatIDR(b.revenue_total)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 mb-2">
                <AutoCard label="Jumlah Orderan" value={String(autoData.order_count)} />
                <AutoCard label="Pending belum SO" value={String(openPendingCount)} />
              </div>
              <div className="grid grid-cols-3 gap-2 mb-3">
                <AutoCard label="Total Deal" value={`${autoData.deal_qty} unit`} />
                <AutoCard label="Kombo Garansi" value={String(autoData.kombo_garansi)} />
                <AutoCard label="Kombo Non Garansi" value={String(autoData.kombo_non_garansi)} />
              </div>

              {autoData.deals.length > 0 && (
                <div className="space-y-1 mt-2">
                  <p className="text-[11px] text-slate-400 font-medium">Detail deal hari ini:</p>
                  {autoData.deals.map((d, i) => (
                    <div key={i} className="flex items-center gap-2 bg-slate-700 rounded-lg px-3 py-1.5">
                      <span className="shrink-0 text-xs font-bold text-brand w-12">{d.qty} unit</span>
                      <span className="text-sm text-slate-200">{d.name}</span>
                    </div>
                  ))}
                </div>
              )}

              {autoData.deal_qty === 0 && (
                <p className="text-xs text-slate-400 text-center py-2">
                  Belum ada orderan untuk {picName} hari ini. Input di menu Multiwarehouse → Orderan.
                </p>
              )}
            </>
          )}
        </div>

        {/* MANUAL: Chat + Upload */}
        <form onSubmit={handleSave}>
          <SectionCard title="Tim Penjualan (isi manual)">
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <Labeled label="Total Revenue dari Live (Rp)">
                  <input type="number" min={0} value={liveRevenue}
                    onChange={(e) => setLiveRevenue(e.target.value)} placeholder="0" className={INPUT} />
                  {num(liveRevenue) > 0 && <p className="text-[11px] text-slate-400 mt-1 text-right">{formatIDR(num(liveRevenue))}</p>}
                </Labeled>
              </div>
              <Labeled label="Total Unit Laptop">
                <input type="number" min={0} value={unitLaptop}
                  onChange={(e) => setUnitLaptop(e.target.value)} placeholder="0" className={INPUT} />
              </Labeled>
              <Labeled label="Total Unit Aksesoris">
                <input type="number" min={0} value={unitAksesoris}
                  onChange={(e) => setUnitAksesoris(e.target.value)} placeholder="0" className={INPUT} />
              </Labeled>
              <Labeled label="Jumlah Video yang di Upload">
                <input type="number" min={0} value={videoCount}
                  onChange={(e) => setVideoCount(e.target.value)} placeholder="0" className={INPUT} />
              </Labeled>
              <Labeled label="Chat Masuk (opsional, buat Monitoring Tren)">
                <input type="number" min={0} value={chatCount}
                  onChange={(e) => setChatCount(e.target.value)} placeholder="0" className={INPUT} />
              </Labeled>
            </div>
            {autoData && autoData.deal_qty > 0 && (
              <p className="text-[11px] text-slate-400 mt-2">Patokan: total unit di orderan hari ini {autoData.deal_qty} unit (laptop + aksesoris).</p>
            )}
          </SectionCard>

          <SectionCard title="Loss (isi manual)">
            {lossItems.length > 0 && (
              <div className="space-y-1.5 mb-2">
                {lossItems.map((item, i) => {
                  const isEditing = editingLossIdx === i;
                  return (
                    <div key={i} className="flex items-center gap-2 rounded-lg px-3 py-2 bg-danger-light">
                      {isEditing ? (
                        <input
                          value={editLossText}
                          onChange={(e) => setEditLossText(e.target.value)}
                          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); saveEditLoss(i); } if (e.key === "Escape") cancelEditLoss(); }}
                          autoFocus
                          className="flex-1 px-2 py-1 rounded-md border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-brand"
                        />
                      ) : (
                        <span className="flex-1 text-sm text-slate-800">{item}</span>
                      )}
                      {isEditing ? (
                        <>
                          <button type="button" onClick={() => saveEditLoss(i)} className="shrink-0 text-success hover:text-success/80"><Check size={14} /></button>
                          <button type="button" onClick={cancelEditLoss} className="shrink-0 text-slate-400 hover:text-danger"><X size={14} /></button>
                        </>
                      ) : (
                        <>
                          <button type="button" onClick={() => startEditLoss(i)} className="shrink-0 text-slate-400 hover:text-brand-hover"><Pencil size={13} /></button>
                          <button type="button" onClick={() => handleRemoveLossItem(i)} className="shrink-0 text-slate-400 hover:text-danger"><Trash2 size={14} /></button>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            <div className="flex gap-2">
              <input
                type="text" value={newLossItem}
                onChange={(e) => setNewLossItem(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAddLossItem(); } }}
                placeholder="Produk yang loss (misal: Asus V16 rusak)"
                className={INPUT}
              />
              <button type="button" onClick={handleAddLossItem}
                className="shrink-0 px-3 py-2 rounded-lg bg-danger-light hover:bg-danger hover:text-white text-danger font-semibold text-xs border border-danger/30">
                <Plus size={15} />
              </button>
            </div>
            {lossItems.length === 0 && <p className="text-[11px] text-slate-400 mt-1.5">Kosongkan jika tidak ada loss.</p>}
          </SectionCard>

          <SectionCard title="Operasional">
            <div className="grid grid-cols-3 gap-2 mb-3">
              <OpsStat label="Order Hari ini" value={ops?.orders_today} />
              <OpsStat label="Pesanan Terkirim" value={ops?.orders_shipped} />
              <OpsStat label="Pesanan Pending" value={ops?.orders_pending} />
              <OpsStat label="Retur Masuk" value={ops?.retur_today} />
              <OpsStat label="Retur belum Diproses" value={ops?.retur_unprocessed} />
            </div>
            <p className="text-[11px] text-slate-400 mb-3">Angka di atas otomatis (semua toko): terkirim = status Done di Orderan, retur dari menu Retur &amp; Gagal Kirim.</p>
            <div className="grid grid-cols-2 gap-3">
              <Labeled label="Total Unboxing Video Retur">
                <input type="number" min={0} value={opsUnboxing}
                  onChange={(e) => setOpsUnboxing(e.target.value)} placeholder="0" className={INPUT} />
              </Labeled>
              <Labeled label="Total Barang Service">
                <input type="number" min={0} value={opsService}
                  onChange={(e) => setOpsService(e.target.value)} placeholder="0" className={INPUT} />
              </Labeled>
              <div className="col-span-2">
                <Labeled label="Case Operasional yang Muncul (satu case per baris)">
                  <textarea value={opsCases} onChange={(e) => setOpsCases(e.target.value)} rows={3}
                    placeholder="Kosongkan jika tidak ada case" className={INPUT + " resize-y"} />
                </Labeled>
              </div>
            </div>
          </SectionCard>

          <button type="submit" disabled={saving || !autoData}
            className="btn-bounce w-full py-2.5 rounded-xl bg-brand hover:bg-brand-hover text-slate-900 font-semibold text-sm flex items-center justify-center gap-2 mb-4">
            {saving ? <Loader2 size={15} className="animate-spin" /> : saved ? <Check size={15} /> : null}
            {saved ? "Tersimpan!" : "Simpan Report"}
          </button>
        </form>

        {/* Pending Items */}
        <SectionCard title={`Pending (${pendingItems.filter(p => p.status === "pending").length} open)`}>
          {pendingItems.length > 0 && (
            <div className="space-y-1.5 mb-3">
              {pendingItems.map((p) => {
                const isEditing = editingPendingId === p.id;
                return (
                  <div key={p.id} className={`flex items-center gap-2 rounded-lg px-3 py-2 ${p.status === "done" ? "bg-success-light" : "bg-warning-light"}`}>
                    <button onClick={() => handleTogglePending(p)} className="shrink-0">
                      {p.status === "done"
                        ? <CheckCircle2 size={16} className="text-success" />
                        : <Circle size={16} className="text-warning" />}
                    </button>
                    {isEditing ? (
                      <input
                        value={editPendingText}
                        onChange={(e) => setEditPendingText(e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); saveEditPending(p.id); } if (e.key === "Escape") cancelEditPending(); }}
                        autoFocus
                        className="flex-1 px-2 py-1 rounded-md border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-brand"
                      />
                    ) : (
                      <span className={`flex-1 text-sm ${p.status === "done" ? "line-through text-slate-400" : "text-slate-800"}`}>
                        {p.product_name}
                      </span>
                    )}
                    {!isEditing && <span className="text-[10px] text-slate-400 shrink-0">{p.report_date}</span>}
                    {isEditing ? (
                      <>
                        <button onClick={() => saveEditPending(p.id)} className="shrink-0 text-success hover:text-success/80"><Check size={14} /></button>
                        <button onClick={cancelEditPending} className="shrink-0 text-slate-400 hover:text-danger"><X size={14} /></button>
                      </>
                    ) : (
                      <>
                        <button onClick={() => startEditPending(p)} className="shrink-0 text-slate-300 hover:text-brand-hover"><Pencil size={13} /></button>
                        <button onClick={() => handleRemovePending(p.id)} className="shrink-0 text-slate-300 hover:text-danger"><Trash2 size={14} /></button>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <form onSubmit={handleAddPending} className="flex gap-2">
            <input value={newPendingName} onChange={(e) => setNewPendingName(e.target.value)}
              placeholder="Produk yang masih pending (misal: Asus V16)"
              className={INPUT + " flex-1"} />
            <button type="submit"
              className="shrink-0 px-3 py-2 rounded-lg bg-warning-light hover:bg-warning text-warning font-semibold text-xs border border-warning/30">
              <Plus size={15} />
            </button>
          </form>
        </SectionCard>

        {/* Generate WA */}
        <button onClick={handleGenerateWA}
          className="btn-bounce w-full py-3 rounded-xl bg-success text-white font-semibold text-sm flex items-center justify-center gap-2 mt-2">
          <Send size={16} /> Generate Report WA
        </button>
      </div>

      {/* WA Modal */}
      {showWa && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h2 className="font-bold text-slate-900">Report WA — {picName}</h2>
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
              {picWa && (
                <a href={`https://wa.me/${picWa.replace(/\D/g, "")}?text=${encodeURIComponent(waText)}`}
                  target="_blank" rel="noopener noreferrer"
                  className="px-4 py-2.5 rounded-xl bg-success text-white font-semibold text-sm flex items-center gap-2">
                  <Send size={15} /> Kirim WA
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SectionCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 mb-4">
      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">{title}</h3>
      {children}
    </div>
  );
}

function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-[11px] text-slate-500">{label}</label>
      <div className="mt-1">{children}</div>
    </div>
  );
}

function AutoCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-slate-800 rounded-xl border border-slate-700 p-3 text-center">
      <p className="text-xs text-slate-400 mb-1">{label}</p>
      <p className="text-sm font-bold text-white leading-tight">{value}</p>
    </div>
  );
}

function OpsStat({ label, value }: { label: string; value: number | undefined }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-center">
      <p className="text-[11px] text-slate-500 mb-0.5">{label}</p>
      <p className="text-base font-bold text-slate-900">{value ?? "…"}</p>
    </div>
  );
}

function num(v: string): number {
  return parseInt(v.replace(/\D/g, ""), 10) || 0;
}
