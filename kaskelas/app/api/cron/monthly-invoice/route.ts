import { NextRequest, NextResponse } from "next/server";
import { STUDENTS_1KA23 } from "@/app/data/students";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { WEEKLY_FEE } from "@/lib/midtrans";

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

function getPreviousMonthKey(): string {
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const year = prev.getFullYear();
  const month = String(prev.getMonth() + 1).padStart(2, "0");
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

export async function GET(request: NextRequest) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret) {
      const authHeader = request.headers.get("authorization");
      if (authHeader !== `Bearer ${cronSecret}`) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    const resendApiKey = process.env.RESEND_API_KEY;
    if (!resendApiKey) {
      return NextResponse.json(
        { error: "RESEND_API_KEY belum diisi." },
        { status: 500 }
      );
    }

    const monthParam = request.nextUrl.searchParams.get("month");
    const monthKey =
      monthParam && /^\d{4}-\d{2}$/.test(monthParam)
        ? monthParam
        : getPreviousMonthKey();
    const monthLabel = formatMonthLabel(monthKey);

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("kas_payments")
      .select("npm, week_key")
      .eq("month_key", monthKey);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const record: Record<string, Record<string, boolean>> = {};
    for (const row of data ?? []) {
      if (!record[row.npm]) record[row.npm] = {};
      record[row.npm][row.week_key] = true;
    }

    let totalChecks = 0;
    let fullPaidStudents = 0;

    const rowsHtml = STUDENTS_1KA23.map((s) => {
      const rec = record[s.npm] ?? {};
      const w1 = Boolean(rec.w1);
      const w2 = Boolean(rec.w2);
      const w3 = Boolean(rec.w3);
      const w4 = Boolean(rec.w4);
      const paidCount = [w1, w2, w3, w4].filter(Boolean).length;
      totalChecks += paidCount;
      if (paidCount === 4) fullPaidStudents += 1;

      const badge = (paid: boolean) =>
        paid
          ? '<span style="color:#113C2E;font-weight:bold;">✓</span>'
          : '<span style="color:#9AA69E;">—</span>';

      return `
        <tr>
          <td style="padding:8px;border-bottom:1px solid #e5e8df;">${String(s.id).padStart(2, "0")}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e8df;font-weight:600;">${s.name}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e8df;font-family:monospace;">${s.npm}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e8df;text-align:center;">${badge(w1)}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e8df;text-align:center;">${badge(w2)}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e8df;text-align:center;">${badge(w3)}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e8df;text-align:center;">${badge(w4)}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e8df;text-align:right;font-weight:600;">${formatRupiah(paidCount * WEEKLY_FEE)}</td>
        </tr>
      `;
    }).join("");

    const totalMoney = totalChecks * WEEKLY_FEE;
    const toEmail = process.env.INVOICE_EMAIL_TO || "rizkyansyahghozi@gmail.com";
    const fromEmail =
      process.env.RESEND_FROM_EMAIL || "KasKita 1KA23 <onboarding@resend.dev>";

    const html = `
      <div style="font-family:Arial,sans-serif;max-width:720px;margin:0 auto;color:#14261E;">
        <div style="background:#113C2E;color:#ffffff;padding:24px;border-radius:12px;">
          <p style="margin:0;font-size:12px;color:#DFF3A4;text-transform:uppercase;letter-spacing:1px;">Invoice Bulanan Kas Kelas</p>
          <h1 style="margin:6px 0 0;font-size:24px;">Kas Kelas 1KA23 — ${monthLabel}</h1>
        </div>

        <div style="display:flex;gap:12px;margin:16px 0;">
          <div style="flex:1;background:#E5F4B5;padding:14px;border-radius:10px;">
            <div style="font-size:12px;color:#2E4A3B;">Total Kas Terkumpul</div>
            <div style="font-size:20px;font-weight:bold;color:#113C2E;margin-top:4px;">${formatRupiah(totalMoney)}</div>
          </div>
          <div style="flex:1;background:#F6F7F2;padding:14px;border-radius:10px;border:1px solid #E5E8DF;">
            <div style="font-size:12px;color:#5E6D64;">Minggu Terbayar</div>
            <div style="font-size:20px;font-weight:bold;margin-top:4px;">${totalChecks} / ${STUDENTS_1KA23.length * 4}</div>
          </div>
          <div style="flex:1;background:#F6F7F2;padding:14px;border-radius:10px;border:1px solid #E5E8DF;">
            <div style="font-size:12px;color:#5E6D64;">Lunas Penuh</div>
            <div style="font-size:20px;font-weight:bold;margin-top:4px;">${fullPaidStudents} / ${STUDENTS_1KA23.length}</div>
          </div>
        </div>

        <table style="width:100%;border-collapse:collapse;font-size:13px;margin-top:12px;">
          <thead>
            <tr style="background:#F4F7EE;text-align:left;font-size:11px;text-transform:uppercase;color:#5E6D64;">
              <th style="padding:8px;">No</th>
              <th style="padding:8px;">Nama</th>
              <th style="padding:8px;">NPM</th>
              <th style="padding:8px;text-align:center;">M1</th>
              <th style="padding:8px;text-align:center;">M2</th>
              <th style="padding:8px;text-align:center;">M3</th>
              <th style="padding:8px;text-align:center;">M4</th>
              <th style="padding:8px;text-align:right;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <p style="font-size:11px;color:#6E7D74;margin-top:16px;">
          Email ini dikirim otomatis oleh sistem KasKita 1KA23.
        </p>
      </div>
    `;

    const resendRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [toEmail],
        subject: `[Invoice Kas 1KA23] Rekap Iuran ${monthLabel}`,
        html,
      }),
    });

    const resendData = await resendRes.json();
    if (!resendRes.ok) {
      return NextResponse.json(
        { error: resendData.message || "Gagal mengirim email via Resend." },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      month: monthKey,
      to: toEmail,
      emailId: resendData.id,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
