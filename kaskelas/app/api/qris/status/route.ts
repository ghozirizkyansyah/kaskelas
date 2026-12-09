import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import {
  getMidtransAuthHeader,
  getMidtransBaseUrl,
  markTransactionPaid,
} from "@/lib/midtrans";

export async function GET(request: NextRequest) {
  try {
    const orderId = request.nextUrl.searchParams.get("orderId")?.trim();
    if (!orderId) {
      return NextResponse.json(
        { error: "orderId wajib diisi." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const { data: tx, error } = await supabase
      .from("kas_transactions")
      .select("order_id, status, amount, weeks, month_key, npm")
      .eq("order_id", orderId)
      .single();

    if (error || !tx) {
      return NextResponse.json(
        { error: "Transaksi tidak ditemukan." },
        { status: 404 }
      );
    }

    if (tx.status === "paid") {
      return NextResponse.json({ orderId, status: "paid" });
    }

    // Fallback check directly to Midtrans in case webhook is delayed
    const statusRes = await fetch(
      `${getMidtransBaseUrl()}/v2/${encodeURIComponent(orderId)}/status`,
      {
        headers: {
          Accept: "application/json",
          Authorization: getMidtransAuthHeader(),
        },
        cache: "no-store",
      }
    );

    if (statusRes.ok) {
      const midtransData = await statusRes.json();
      const txStatus = midtransData.transaction_status;

      if (txStatus === "settlement" || txStatus === "capture") {
        await markTransactionPaid(supabase, orderId);
        return NextResponse.json({ orderId, status: "paid" });
      }

      if (txStatus === "expire") {
        await supabase
          .from("kas_transactions")
          .update({ status: "expired" })
          .eq("order_id", orderId);
        return NextResponse.json({ orderId, status: "expired" });
      }

      if (txStatus === "cancel" || txStatus === "deny") {
        await supabase
          .from("kas_transactions")
          .update({ status: "failed" })
          .eq("order_id", orderId);
        return NextResponse.json({ orderId, status: "failed" });
      }
    }

    return NextResponse.json({ orderId, status: tx.status });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
