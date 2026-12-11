"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { STUDENTS_1KA23, Student } from "./data/students";

type WeekKey = "w1" | "w2" | "w3" | "w4";

interface MonthRecord {
  [npm: string]: {
    w1?: boolean;
    w2?: boolean;
    w3?: boolean;
    w4?: boolean;
  };
}

interface QrisSession {
  orderId: string;
  qrisUrl: string | null;
  amount: number;
  weeks: WeekKey[];
  status: "pending" | "paid" | "expired" | "failed";
}

const WEEKLY_FEE = 5000;

const MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const WEEKS: { key: WeekKey; short: string; label: string }[] = [
  { key: "w1", short: "M1", label: "Minggu 1" },
  { key: "w2", short: "M2", label: "Minggu 2" },
  { key: "w3", short: "M3", label: "Minggu 3" },
  { key: "w4", short: "M4", label: "Minggu 4" },
];

function getDefaultMonthKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function formatMonthLabel(monthKey: string): string {
  const [year, monthStr] = monthKey.split("-");
  const idx = parseInt(monthStr, 10) - 1;
  return `${MONTHS[idx] ?? monthStr} ${year}`;
}

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export default function Home() {
  const [selectedNpm, setSelectedNpm] = useState<string>("");
  const [selectedMonth, setSelectedMonth] = useState<string>(getDefaultMonthKey);
  const [selectedWeeks, setSelectedWeeks] = useState<WeekKey[]>(["w1"]);
  const [monthData, setMonthData] = useState<MonthRecord>({});
  const [isLoadingPayments, setIsLoadingPayments] = useState<boolean>(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [isCreatingQris, setIsCreatingQris] = useState<boolean>(false);
  const [qrisSession, setQrisSession] = useState<QrisSession | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  }, []);

  const fetchMonthPayments = useCallback(async (month: string) => {
    setIsLoadingPayments(true);
    setApiError(null);
    try {
      const res = await fetch(`/api/payments?month=${encodeURIComponent(month)}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal memuat data kas.");
      }
      setMonthData(data.payments ?? {});
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Gagal memuat data kas.");
      setMonthData({});
    } finally {
      setIsLoadingPayments(false);
    }
  }, []);

  useEffect(() => {
    fetchMonthPayments(selectedMonth);
  }, [selectedMonth, fetchMonthPayments]);

  const selectedStudent: Student | undefined = useMemo(
    () => STUDENTS_1KA23.find((s) => s.npm === selectedNpm),
    [selectedNpm]
  );

  const studentPaidMap = useMemo(() => {
    if (!selectedStudent) return {};
    return monthData[selectedStudent.npm] ?? {};
  }, [monthData, selectedStudent]);

  useEffect(() => {
    if (!selectedStudent) {
      setSelectedWeeks(["w1"]);
      return;
    }
    const rec = monthData[selectedStudent.npm] ?? {};
    const firstUnpaid = WEEKS.find((w) => !rec[w.key]);
    setSelectedWeeks(firstUnpaid ? [firstUnpaid.key] : []);
  }, [selectedNpm, selectedMonth]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleWeekSelection = (week: WeekKey) => {
    setSelectedWeeks((prev) =>
      prev.includes(week) ? prev.filter((w) => w !== week) : [...prev, week]
    );
  };

  const totalAmount = selectedWeeks.length * WEEKLY_FEE;

  const handleCreateQris = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudent || selectedWeeks.length === 0) return;

    setIsCreatingQris(true);
    setApiError(null);
    try {
      const res = await fetch("/api/qris/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          npm: selectedStudent.npm,
          monthKey: selectedMonth,
          weeks: selectedWeeks,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal membuat QRIS.");
      }

      setQrisSession({
        orderId: data.orderId,
        qrisUrl: data.qrisUrl,
        amount: data.amount,
        weeks: data.weeks,
        status: "pending",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal membuat QRIS.";
      setApiError(msg);
      showToast(msg);
    } finally {
      setIsCreatingQris(false);
    }
  };

  useEffect(() => {
    if (!qrisSession || qrisSession.status !== "pending") return;

    const intervalId = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/qris/status?orderId=${encodeURIComponent(qrisSession.orderId)}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = await res.json();

        if (data.status === "paid") {
          setQrisSession((prev) => (prev ? { ...prev, status: "paid" } : null));
          await fetchMonthPayments(selectedMonth);
          showToast("Pembayaran masuk & otomatis tercatat di dashboard!");
        } else if (data.status === "expired" || data.status === "failed") {
          setQrisSession((prev) =>
            prev ? { ...prev, status: data.status } : null
          );
        }
      } catch {
        // Ignore transient network errors during polling
      }
    }, 3000);

    return () => clearInterval(intervalId);
  }, [qrisSession, selectedMonth, fetchMonthPayments, showToast]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return STUDENTS_1KA23;
    return STUDENTS_1KA23.filter(
      (s) => s.name.toLowerCase().includes(q) || s.npm.includes(q)
    );
  }, [searchQuery]);

  const stats = useMemo(() => {
    let totalChecks = 0;
    let fullPaidStudents = 0;
    for (const s of STUDENTS_1KA23) {
      const rec = monthData[s.npm] ?? {};
      const count = WEEKS.filter((w) => rec[w.key]).length;
      totalChecks += count;
      if (count === 4) fullPaidStudents += 1;
    }
    return {
      totalChecks,
      maxChecks: STUDENTS_1KA23.length * 4,
      totalMoney: totalChecks * WEEKLY_FEE,
      fullPaidStudents,
    };
  }, [monthData]);

  return (
    <div className="min-h-screen bg-[#F6F7F2] text-[#14261E] flex flex-col">
      {/* Top Navbar */}
      <header className="border-b border-[#E5E8DF] bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#113C2E] text-[#DFF3A4]">
              <svg
                className="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"
                />
              </svg>
            </div>
            <span className="text-lg font-bold tracking-tight text-[#113C2E]">
              KasKita
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden text-xs font-medium text-[#64746C] sm:inline">
              Periode iuran
            </span>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="rounded-xl border border-[#DCE2D5] bg-[#F8FAF5] px-3 py-1.5 text-xs font-semibold text-[#113C2E] outline-none focus:border-[#113C2E]"
            />
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed right-4 bottom-4 z-50 rounded-xl bg-[#113C2E] px-4 py-3 text-sm font-medium text-white shadow-lg">
          {toastMessage}
        </div>
      )}

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-4 py-6 sm:px-6">
        {/* Hero Banner */}
        <section className="relative overflow-hidden rounded-2xl bg-[#113C2E] px-6 py-7 text-white shadow-sm sm:px-8">
          <div
            className="pointer-events-none absolute inset-y-0 right-0 w-1/2 opacity-15"
            style={{
              backgroundImage:
                "linear-gradient(to right, #DFF3A4 1px, transparent 1px), linear-gradient(to bottom, #DFF3A4 1px, transparent 1px)",
              backgroundSize: "28px 28px",
            }}
          />
          <div className="relative flex items-center justify-between gap-6">
            <div>
              <span className="inline-block rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold tracking-wider text-[#DFF3A4] uppercase">
                Iuran Mingguan / Rp 5.000
              </span>
              <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight sm:text-4xl">
                Kas Kelas 1KA23
              </h1>
              <p className="mt-1.5 text-xs text-emerald-100/90 sm:text-sm">
                ⚡ Bayar lewat QRIS. Status iuran diperbarui otomatis setelah pembayaran berhasil.
              </p>
            </div>

            <div className="hidden shrink-0 sm:flex h-20 w-20 rotate-6 items-center justify-center rounded-2xl bg-[#DFF3A4] text-[#113C2E] shadow-md">
              <svg
                className="h-10 w-10"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                />
              </svg>
            </div>
          </div>
        </section>

        {apiError && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <strong>Info Konfigurasi:</strong> {apiError}
          </div>
        )}

        {/* Stats Cards */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-[#D4E79E] bg-[#E5F4B5] p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[#2E4A3B]">
                Total kas terkumpul
              </p>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#113C2E]/10 text-[#113C2E]">
                <svg
                  className="h-4 w-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"
                  />
                </svg>
              </span>
            </div>
            <p className="mt-2 text-2xl font-extrabold text-[#113C2E] sm:text-3xl">
              {formatRupiah(stats.totalMoney)}
            </p>
            <p className="mt-1 text-xs text-[#3C5B4A]">
              {formatMonthLabel(selectedMonth)}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E5E8DF] bg-white p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[#5E6D64]">
                Minggu terbayar
              </p>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#F3F5EE] text-[#113C2E]">
                <svg
                  className="h-4 w-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                  />
                </svg>
              </span>
            </div>
            <p className="mt-2 text-2xl font-extrabold text-[#14261E] sm:text-3xl">
              {stats.totalChecks} / {stats.maxChecks}
            </p>
            <p className="mt-1 text-xs text-[#6E7D74]">Minggu iuran kelas</p>
          </div>

          <div className="rounded-2xl border border-[#E5E8DF] bg-white p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[#5E6D64]">
                Lunas 1 bulan penuh
              </p>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#F3F5EE] text-[#113C2E]">
                <svg
                  className="h-4 w-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"
                  />
                </svg>
              </span>
            </div>
            <p className="mt-2 text-2xl font-extrabold text-[#14261E] sm:text-3xl">
              {stats.fullPaidStudents} / {STUDENTS_1KA23.length}
            </p>
            <p className="mt-1 text-xs text-[#6E7D74]">Mahasiswa sudah lunas</p>
          </div>
        </section>

        {/* Main 2-Column Layout: Table Left, Payment Form Right */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left: Dashboard Rekap */}
          <section className="lg:col-span-8">
            <div className="rounded-2xl border border-[#E5E8DF] bg-white p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-bold text-[#14261E]">
                    Rekap iuran mahasiswa
                  </h2>
                  <p className="text-xs text-[#6E7D74]">
                    {isLoadingPayments
                      ? "Memuat data terbaru..."
                      : `${formatMonthLabel(selectedMonth)} • ${STUDENTS_1KA23.length} mahasiswa • 4 minggu`}
                  </p>
                </div>
                <div className="relative">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama atau NPM..."
                    className="w-full rounded-xl border border-[#DCE2D5] bg-[#FAFBF8] px-3.5 py-2 text-xs outline-none focus:border-[#113C2E] sm:w-56"
                  />
                </div>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-y border-[#E9ECE3] bg-[#F4F7EE] text-[11px] font-semibold text-[#5E6D64] uppercase">
                      <th className="px-3 py-2.5">No.</th>
                      <th className="px-3 py-2.5">Nama mahasiswa</th>
                      <th className="px-3 py-2.5">NPM</th>
                      <th className="px-2 py-2.5 text-center">M1</th>
                      <th className="px-2 py-2.5 text-center">M2</th>
                      <th className="px-2 py-2.5 text-center">M3</th>
                      <th className="px-2 py-2.5 text-center">M4</th>
                      <th className="px-3 py-2.5 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F2EC]">
                    {filteredStudents.map((student) => {
                      const rec = monthData[student.npm] ?? {};
                      const paidCount = WEEKS.filter((w) => rec[w.key]).length;
                      return (
                        <tr
                          key={student.npm}
                          className="transition hover:bg-[#FAFBF8]"
                        >
                          <td className="px-3 py-2.5 text-xs text-[#7B8A80]">
                            {String(student.id).padStart(2, "0")}
                          </td>
                          <td className="px-3 py-2.5 font-semibold text-[#14261E]">
                            {student.name}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-xs text-[#5E6D64]">
                            {student.npm}
                          </td>
                          {WEEKS.map((w) => {
                            const isPaid = Boolean(rec[w.key]);
                            return (
                              <td key={w.key} className="px-2 py-2.5 text-center">
                                <span
                                  title={`${w.label}: ${isPaid ? "Lunas" : "Belum bayar"}`}
                                  className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${
                                    isPaid
                                      ? "bg-[#DFF3A4] text-[#113C2E]"
                                      : "bg-[#F1F3ED] text-[#9AA69E]"
                                  }`}
                                >
                                  {isPaid ? "✓" : "—"}
                                </span>
                              </td>
                            );
                          })}
                          <td className="px-3 py-2.5 text-right font-semibold text-[#14261E]">
                            {formatRupiah(paidCount * WEEKLY_FEE)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#F0F2EC] pt-3 text-[11px] text-[#6E7D74]">
                <div className="flex items-center gap-4">
                  <span className="flex items-center gap-1.5">
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#DFF3A4] text-[10px] font-bold text-[#113C2E]">
                      ✓
                    </span>
                    Lunas
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#F1F3ED] text-[10px] font-bold text-[#9AA69E]">
                      —
                    </span>
                    Belum bayar
                  </span>
                </div>
                <span>
                  Menampilkan {filteredStudents.length} dari {STUDENTS_1KA23.length} mahasiswa
                </span>
              </div>
            </div>
          </section>

          {/* Right: Form Pembayaran */}
          <section className="lg:col-span-4">
            <div className="rounded-2xl border border-[#E5E8DF] bg-white p-5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EAF4D3] text-[#113C2E]">
                  <svg
                    className="h-4 w-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z"
                    />
                  </svg>
                </div>
                <div>
                  <h2 className="text-base font-bold text-[#14261E]">
                    Bayar kas kelas
                  </h2>
                  <p className="text-[11px] text-[#6E7D74]">
                    Pilih nama dan minggu yang ingin dibayar.
                  </p>
                </div>
              </div>

              <form onSubmit={handleCreateQris} className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="student-name"
                    className="block text-xs font-semibold text-[#2E3F35]"
                  >
                    Nama mahasiswa
                  </label>
                  <select
                    id="student-name"
                    value={selectedNpm}
                    onChange={(e) => setSelectedNpm(e.target.value)}
                    required
                    className="mt-1.5 w-full rounded-xl border border-[#DCE2D5] bg-white px-3 py-2.5 text-sm text-[#14261E] outline-none focus:border-[#113C2E]"
                  >
                    <option value="">-- Pilih Nama Anda --</option>
                    {STUDENTS_1KA23.map((student) => (
                      <option key={student.npm} value={student.npm}>
                        {student.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="student-npm"
                    className="block text-xs font-semibold text-[#2E3F35]"
                  >
                    NPM (otomatis)
                  </label>
                  <input
                    id="student-npm"
                    type="text"
                    readOnly
                    value={selectedStudent ? selectedStudent.npm : ""}
                    placeholder="Pilih nama terlebih dahulu"
                    className="mt-1.5 w-full rounded-xl border border-[#E5E8DF] bg-[#F3F5EE] px-3 py-2.5 font-mono text-sm text-[#4A5B51] outline-none"
                  />
                </div>

                <div>
                  <span className="block text-xs font-semibold text-[#2E3F35]">
                    Pilih minggu
                  </span>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    {WEEKS.map((w) => {
                      const alreadyPaid = Boolean(studentPaidMap[w.key]);
                      const isChecked = selectedWeeks.includes(w.key);
                      return (
                        <button
                          key={w.key}
                          type="button"
                          disabled={alreadyPaid || !selectedStudent}
                          onClick={() => toggleWeekSelection(w.key)}
                          className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                            alreadyPaid
                              ? "cursor-not-allowed border-[#C7E388] bg-[#EAF4D3] text-[#113C2E]"
                              : isChecked
                              ? "border-[#113C2E] bg-[#EAF4D3]/60 text-[#113C2E]"
                              : "border-[#DCE2D5] bg-white text-[#4A5B51] hover:bg-[#FAFBF8] disabled:cursor-not-allowed disabled:opacity-50"
                          }`}
                        >
                          <span>{w.label}</span>
                          <span className="text-[11px]">
                            {alreadyPaid ? "✓" : isChecked ? "✓" : "Rp 5.000"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl border border-[#E5E8DF] bg-[#F6F7F2] p-3.5">
                  <div className="flex items-center justify-between text-xs text-[#5E6D64]">
                    <span>{selectedWeeks.length} minggu dipilih</span>
                    <span>
                      {selectedWeeks.length} × {formatRupiah(WEEKLY_FEE)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-sm font-bold text-[#14261E]">
                    <span>Total bayar</span>
                    <span className="text-lg font-extrabold text-[#113C2E]">
                      {formatRupiah(totalAmount)}
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={
                    !selectedStudent ||
                    selectedWeeks.length === 0 ||
                    isCreatingQris
                  }
                  className="w-full rounded-xl bg-[#113C2E] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#0C2D22] disabled:cursor-not-allowed disabled:bg-[#C7CEC7]"
                >
                  {isCreatingQris ? "Membuat QRIS..." : "Bayar dengan QRIS"}
                </button>

                <p className="text-center text-[11px] text-[#6E7D74]">
                  Pembayaran berhasil tercatat otomatis
                </p>
              </form>
            </div>
          </section>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#E5E8DF] bg-white/70">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 text-xs text-[#6E7D74] sm:px-6">
          <span>
            <strong className="text-[#113C2E]">KasKita</strong> / Kelas 1KA23
          </span>
          <span>Periode {formatMonthLabel(selectedMonth)}</span>
        </div>
      </footer>

      {/* Dynamic QRIS Auto-Detect Modal */}
      {qrisSession && selectedStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[#E5E8DF] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#113C2E]">
                  Scan QRIS Kas 1KA23
                </h3>
                <p className="text-xs text-[#5E6D64]">
                  {selectedStudent.name} ({selectedStudent.npm}) •{" "}
                  {WEEKS.filter((w) => qrisSession.weeks.includes(w.key))
                    .map((w) => w.short)
                    .join(", ")}{" "}
                  ({formatMonthLabel(selectedMonth)})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQrisSession(null)}
                className="rounded-lg p-1 text-[#6E7D74] hover:bg-[#F3F5EE]"
              >
                ✕
              </button>
            </div>

            <div className="mt-3 rounded-xl bg-[#EAF4D3] px-4 py-2.5 text-center">
              <p className="text-xs font-medium text-[#2E4A3B]">
                Nominal Otomatis:
              </p>
              <p className="text-xl font-extrabold text-[#113C2E]">
                {formatRupiah(qrisSession.amount)}
              </p>
            </div>

            {qrisSession.status === "paid" ? (
              <div className="mt-4 rounded-xl border border-[#C7E388] bg-[#EAF4D3]/60 p-6 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#113C2E] text-2xl text-[#DFF3A4]">
                  ✓
                </div>
                <h4 className="mt-3 text-base font-bold text-[#113C2E]">
                  Pembayaran Berhasil Terdeteksi!
                </h4>
                <p className="mt-1 text-xs text-[#3C5B4A]">
                  Ceklis mingguan di dashboard sudah terisi otomatis.
                </p>
              </div>
            ) : (
              <>
                <div className="mt-3 flex justify-center rounded-xl border border-[#E5E8DF] bg-[#FAFBF8] p-3">
                  {qrisSession.qrisUrl ? (
                    <img
                      src={qrisSession.qrisUrl}
                      alt="QRIS Dinamis Kas 1KA23"
                      className="h-64 w-64 rounded-lg object-contain"
                    />
                  ) : (
                    <p className="py-12 text-xs text-[#6E7D74]">
                      QRIS tidak tersedia.
                    </p>
                  )}
                </div>

                <div className="mt-3 flex items-center justify-center gap-2 text-xs font-medium text-[#5E6D64]">
                  {qrisSession.status === "pending" ? (
                    <>
                      <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#113C2E]" />
                      <span>Menunggu pembayaran masuk (deteksi otomatis)...</span>
                    </>
                  ) : (
                    <span className="text-rose-600">
                      QRIS kedaluwarsa atau gagal. Silakan buat ulang.
                    </span>
                  )}
                </div>
              </>
            )}

            <div className="mt-4">
              <button
                type="button"
                onClick={() => setQrisSession(null)}
                className="w-full rounded-xl border border-[#DCE2D5] px-4 py-2.5 text-sm font-semibold text-[#14261E] hover:bg-[#FAFBF8]"
              >
                {qrisSession.status === "paid" ? "Selesai" : "Tutup"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
