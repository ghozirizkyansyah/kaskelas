import { NextRequest, NextResponse } from "next/server";
import { STUDENTS_1KA23 } from "@/app/data/students";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import {
  getMidtransAuthHeader,
  getMidtransBaseUrl,
  WEEKLY_FEE,
} from "@/lib/midtrans";

const VALID_WEEKS = new Set(["w1", "w2", "w3", "w4"]);

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const npm = String(body.npm ?? "").trim();
    const monthKey = String(body.monthKey ?? "").trim();
    const weeks: string[] = Array.isArray(body.weeks)
      ? Array.from(new Set<string>(body.weeks.map(String))).filter((w) =>
          VALID_WEEKS.has(w)
        )
      : [];

    const student = STUDENTS_1KA23.find((s) => s.npm === npm);
    if (!student) {
      return NextResponse.json(
        { error: "Mahasiswa tidak ditemukan." },
        { status: 400 }
      );
    }
    if (!/^\d{4}-\d{2}$/.test(monthKey)) {
      return NextResponse.json(
        { error: "Format bulan tidak valid." },
        { status: 400 }
      );
    }
    if (weeks.length === 0) {
      return NextResponse.json(
        { error: "Pilih minimal 1 minggu untuk dibayar." },
        { status: 400 }
      );
    }

    const amount = weeks.length * WEEKLY_FEE;
    const orderId = `KAS1KA23-${npm}-${monthKey.replace("-", "")}-${Date.now()}`;

    const midtransRes = await fetch(`${getMidtransBaseUrl()}/v2/charge`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: getMidtransAuthHeader(),
      },
      body: JSON.stringify({
        payment_type: "qris",
        transaction_details: {
          order_id: orderId,
          gross_amount: amount,
        },
        item_details: [
          {
            id: `kas-${monthKey}`,
            price: WEEKLY_FEE,
            quantity: weeks.length,
            name: `Kas 1KA23 (${weeks.join(",").toUpperCase()})`,
          },
        ],
        customer_details: {
          first_name: student.name,
          last_name: student.npm,
        },
      }),
    });

    const midtransData = await midtransRes.json();
    if (!midtransRes.ok || (midtransData.status_code !== "201" && midtransData.status_code !== "200")) {
      return NextResponse.json(
        {
          error:
            midtransData.status_message ||
            "Gagal membuat QRIS di Midtrans.",
        },
        { status: 502 }
      );
    }

    const qrAction = Array.isArray(midtransData.actions)
      ? midtransData.actions.find(
          (a: { name?: string; url?: string }) => a.name === "generate-qr-code"
        )
      : null;

    const qrisUrl: string | null = qrAction?.url ?? null;
    const qrString: string | null = midtransData.qr_string ?? null;

    const supabase = getSupabaseAdmin();
    const { error: insertErr } = await supabase.from("kas_transactions").insert({
      order_id: orderId,
      month_key: monthKey,
      npm: student.npm,
      student_name: student.name,
      weeks,
      amount,
      status: "pending",
      qris_url: qrisUrl,
      qr_string: qrString,
    });

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    return NextResponse.json({
      orderId,
      qrisUrl,
      qrString,
      amount,
      weeks,
      status: "pending",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
