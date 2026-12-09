"use client";

import React, { useEffect, useMemo, useState } from "react";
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

interface AllPayments {
  [monthKey: string]: MonthRecord;
}

const STORAGE_KEY = "kas_1ka23_payments_v1";
const WEEKLY_FEE = 5000;
const TREASURER_PIN = "1KA23";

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
  const [payments, setPayments] = useState<AllPayments>({});
  const [showQrisModal, setShowQrisModal] = useState<boolean>(false);
  const [pinInput, setPinInput] = useState<string>("");
  const [pinError, setPinError] = useState<string>("");
  const [isTreasurerMode, setIsTreasurerMode] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        setPayments(JSON.parse(raw));
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const savePayments = (next: AllPayments) => {
    setPayments(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  };

  const selectedStudent: Student | undefined = useMemo(
    () => STUDENTS_1KA23.find((s) => s.npm === selectedNpm),
    [selectedNpm]
  );

  const currentMonthData: MonthRecord = payments[selectedMonth] ?? {};

  const studentPaidMap = useMemo(() => {
    if (!selectedStudent) return {};
    return currentMonthData[selectedStudent.npm] ?? {};
  }, [currentMonthData, selectedStudent]);

  // Keep selectedWeeks synced with unpaid weeks when student or month changes
  useEffect(() => {
    if (!selectedStudent) {
      setSelectedWeeks(["w1"]);
      return;
    }
    const rec = currentMonthData[selectedStudent.npm] ?? {};
    const firstUnpaid = WEEKS.find((w) => !rec[w.key]);
    setSelectedWeeks(firstUnpaid ? [firstUnpaid.key] : []);
  }, [selectedNpm, selectedMonth]); // eslint-disable-line react-hooks/exhaustive-deps

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const toggleWeekSelection = (week: WeekKey) => {
    setSelectedWeeks((prev) =>
      prev.includes(week) ? prev.filter((w) => w !== week) : [...prev, week]
    );
  };

  const totalAmount = selectedWeeks.length * WEEKLY_FEE;

  const handleOpenQris = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudent || selectedWeeks.length === 0) return;
    setPinInput("");
    setPinError("");
    setShowQrisModal(true);
  };

  const handleVerifyPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudent || selectedWeeks.length === 0) return;

    if (pinInput.trim() !== TREASURER_PIN) {
      setPinError("PIN bendahara salah.");
      return;
    }

    const monthRecord = payments[selectedMonth] ?? {};
    const studentRecord = monthRecord[selectedStudent.npm] ?? {};
    const nextStudentRecord = { ...studentRecord };
    for (const wk of selectedWeeks) {
      nextStudentRecord[wk] = true;
    }

    const updated: AllPayments = {
      ...payments,
      [selectedMonth]: {
        ...monthRecord,
        [selectedStudent.npm]: nextStudentRecord,
      },
    };

    savePayments(updated);
    setShowQrisModal(false);
    setIsTreasurerMode(true);

    const labels = WEEKS.filter((w) => selectedWeeks.includes(w.key))
      .map((w) => w.short)
      .join(", ");
    showToast(
      `Pembayaran ${selectedStudent.name} (${labels} - ${formatRupiah(totalAmount)}) berhasil dicatat!`
    );
  };

  const handleToggleCell = (npm: string, week: WeekKey) => {
    if (!isTreasurerMode) {
      showToast("Aktifkan Mode Bendahara terlebih dahulu untuk mengubah ceklis manual.");
      return;
    }
    const monthRecord = payments[selectedMonth] ?? {};
    const studentRecord = monthRecord[npm] ?? {};
    const currentVal = Boolean(studentRecord[week]);

    const updated: AllPayments = {
      ...payments,
      [selectedMonth]: {
        ...monthRecord,
        [npm]: {
          ...studentRecord,
          [week]: !currentVal,
        },
      },
    };
    savePayments(updated);
  };

  const handleToggleTreasurerMode = () => {
    if (isTreasurerMode) {
      setIsTreasurerMode(false);
      showToast("Mode Bendahara dinonaktifkan.");
      return;
    }
    const entered = window.prompt("Masukkan PIN Bendahara:");
    if (entered === null) return;
    if (entered.trim() === TREASURER_PIN) {
      setIsTreasurerMode(true);
      showToast("Mode Bendahara aktif. Anda bisa klik sel minggu untuk edit.");
    } else {
      showToast("PIN Bendahara salah.");
    }
  };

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
      const rec = currentMonthData[s.npm] ?? {};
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
  }, [currentMonthData]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="bg-gradient-to-r from-indigo-600 to-blue-600 text-white shadow-md">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="inline-block rounded-full bg-white/20 px-3 py-0.5 text-xs font-semibold tracking-wide uppercase">
                Sistem Kas Kelas • {formatRupiah(WEEKLY_FEE)} / Minggu
              </span>
              <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                Kas Kelas 1KA23
              </h1>
              <p className="text-sm text-indigo-100">
                Bayar kas per minggu atau beberapa minggu sekaligus via QRIS
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-xs font-medium text-indigo-100">
                Bulan:
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="ml-2 rounded-lg border border-white/30 bg-white/15 px-3 py-1.5 text-sm font-medium text-white outline-none focus:bg-white/25"
                />
              </label>
              <button
                type="button"
                onClick={handleToggleTreasurerMode}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  isTreasurerMode
                    ? "border-emerald-300 bg-emerald-500 text-white"
                    : "border-white/30 bg-white/15 text-white hover:bg-white/25"
                }`}
              >
                {isTreasurerMode ? "Mode Bendahara: ON" : "Mode Bendahara"}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed right-4 bottom-4 z-50 rounded-xl bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-lg">
          {toastMessage}
        </div>
      )}

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {/* Stats Cards */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium text-slate-500 uppercase">
              Total Kas Terkumpul ({formatMonthLabel(selectedMonth)})
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-600">
              {formatRupiah(stats.totalMoney)}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium text-slate-500 uppercase">
              Minggu Terbayar
            </p>
            <p className="mt-1 text-2xl font-bold text-indigo-600">
              {stats.totalChecks} / {stats.maxChecks} Minggu
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium text-slate-500 uppercase">
              Lunas 1 Bulan Penuh
            </p>
            <p className="mt-1 text-2xl font-bold text-slate-900">
              {stats.fullPaidStudents} / {STUDENTS_1KA23.length} Orang
            </p>
          </div>
        </section>

        {/* Payment Form + Dashboard Grid */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Form Pembayaran */}
          <section className="lg:col-span-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">
                Bayar Kas Kelas
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Pilih nama, tentukan berapa minggu yang ingin dibayar sekaligus, lalu scan QRIS.
              </p>

              <form onSubmit={handleOpenQris} className="mt-4 space-y-4">
                <div>
                  <label
                    htmlFor="student-name"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Nama Mahasiswa
                  </label>
                  <select
                    id="student-name"
                    value={selectedNpm}
                    onChange={(e) => setSelectedNpm(e.target.value)}
                    required
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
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
                    className="block text-sm font-medium text-slate-700"
                  >
                    NPM (Otomatis)
                  </label>
                  <input
                    id="student-npm"
                    type="text"
                    readOnly
                    value={selectedStudent ? selectedStudent.npm : ""}
                    placeholder="Pilih nama terlebih dahulu"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-100 px-3 py-2.5 font-mono text-sm text-slate-700 outline-none"
                  />
                </div>

                <div>
                  <span className="block text-sm font-medium text-slate-700">
                    Pilih Minggu ({formatMonthLabel(selectedMonth)})
                  </span>
                  <div className="mt-2 grid grid-cols-2 gap-2">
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
                              ? "cursor-not-allowed border-emerald-200 bg-emerald-50 text-emerald-700"
                              : isChecked
                              ? "border-indigo-600 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-600"
                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                          }`}
                        >
                          <span>{w.label}</span>
                          <span>
                            {alreadyPaid ? "Lunas ✓" : isChecked ? "✓" : "Rp 5rb"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 p-3">
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>Jumlah minggu dipilih</span>
                    <span className="font-semibold text-slate-900">
                      {selectedWeeks.length} Minggu × {formatRupiah(WEEKLY_FEE)}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-sm font-bold text-indigo-700">
                    <span>Total Bayar</span>
                    <span className="text-base">{formatRupiah(totalAmount)}</span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={!selectedStudent || selectedWeeks.length === 0}
                  className="w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  Bayar dengan QRIS ({formatRupiah(totalAmount)})
                </button>
              </form>
            </div>
          </section>

          {/* Dashboard Rekap */}
          <section className="lg:col-span-8">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Dashboard Kas — {formatMonthLabel(selectedMonth)}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Rekap pembayaran mingguan kelas 1KA23 ({formatRupiah(WEEKLY_FEE)}/minggu).
                  </p>
                </div>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama atau NPM..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 sm:w-56"
                />
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 uppercase">
                      <th className="px-3 py-3">No</th>
                      <th className="px-3 py-3">Nama</th>
                      <th className="px-3 py-3">NPM</th>
                      <th className="px-2 py-3 text-center">M1</th>
                      <th className="px-2 py-3 text-center">M2</th>
                      <th className="px-2 py-3 text-center">M3</th>
                      <th className="px-2 py-3 text-center">M4</th>
                      <th className="px-3 py-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredStudents.map((student) => {
                      const rec = currentMonthData[student.npm] ?? {};
                      const paidCount = WEEKS.filter((w) => rec[w.key]).length;
                      return (
                        <tr
                          key={student.npm}
                          className="transition hover:bg-slate-50/80"
                        >
                          <td className="px-3 py-2.5 text-slate-500">
                            {student.id}
                          </td>
                          <td className="px-3 py-2.5 font-medium text-slate-900">
                            {student.name}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-xs text-slate-600">
                            {student.npm}
                          </td>
                          {WEEKS.map((w) => {
                            const isPaid = Boolean(rec[w.key]);
                            return (
                              <td key={w.key} className="px-2 py-2.5 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleToggleCell(student.npm, w.key)}
                                  title={
                                    isTreasurerMode
                                      ? `Klik untuk ubah status ${w.label}`
                                      : `${w.label}: ${isPaid ? "Sudah bayar" : "Belum bayar"}`
                                  }
                                  className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold transition ${
                                    isPaid
                                      ? "bg-emerald-100 text-emerald-700"
                                      : "bg-slate-100 text-slate-400"
                                  } ${isTreasurerMode ? "cursor-pointer hover:ring-2 hover:ring-indigo-300" : "cursor-default"}`}
                                >
                                  {isPaid ? "✓" : "—"}
                                </button>
                              </td>
                            );
                          })}
                          <td className="px-3 py-2.5 text-right">
                            <span
                              className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                paidCount === 4
                                  ? "bg-emerald-100 text-emerald-700"
                                  : paidCount > 0
                                  ? "bg-amber-100 text-amber-700"
                                  : "bg-slate-100 text-slate-500"
                              }`}
                            >
                              {formatRupiah(paidCount * WEEKLY_FEE)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* QRIS Modal */}
      {showQrisModal && selectedStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Scan QRIS Kas 1KA23
                </h3>
                <p className="text-xs text-slate-500">
                  {selectedStudent.name} ({selectedStudent.npm}) •{" "}
                  {WEEKS.filter((w) => selectedWeeks.includes(w.key))
                    .map((w) => w.short)
                    .join(", ")}{" "}
                  ({formatMonthLabel(selectedMonth)})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowQrisModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <div className="mt-3 rounded-xl bg-indigo-50 px-4 py-2.5 text-center">
              <p className="text-xs text-indigo-700">Nominal Transfer QRIS:</p>
              <p className="text-xl font-extrabold text-indigo-900">
                {formatRupiah(totalAmount)}
              </p>
            </div>

            <div className="mt-3 flex justify-center rounded-xl border border-slate-200 bg-slate-50 p-3">
              <img
                src="/kaskelas/qris-1ka23.jpg"
                alt="QRIS Kas 1KA23"
                className="max-h-72 w-auto rounded-lg object-contain"
              />
            </div>

            <form onSubmit={handleVerifyPayment} className="mt-4 space-y-2.5">
              <label className="block text-xs font-medium text-slate-600">
                Verifikasi Bendahara (setelah scan &amp; bayar):
                <input
                  type="password"
                  value={pinInput}
                  onChange={(e) => {
                    setPinInput(e.target.value);
                    setPinError("");
                  }}
                  placeholder="Masukkan PIN Bendahara (default: 1KA23)"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
                />
              </label>
              {pinError && (
                <p className="text-xs font-medium text-rose-600">{pinError}</p>
              )}
              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setShowQrisModal(false)}
                  className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  className="flex-1 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
                >
                  Verifikasi Lunas
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
