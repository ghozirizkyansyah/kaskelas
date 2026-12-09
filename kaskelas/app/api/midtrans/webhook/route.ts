import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { markTransactionPaid, verifyMidtransSignature } from "@/lib/midtrans";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const orderId = String(body.order_id ?? "");
    const statusCode = String(body.status_code ?? "");
    const grossAmount = String(body.gross_amount ?? "");
    const signatureKey = String(body.signature_key ?? "");
    const transactionStatus = String(body.transaction_status ?? "");

    if (!verifyMidtransSignature(orderId, statusCode, grossAmount, signatureKey)) {
      return NextResponse.json({ error: "Invalid signature" }, { status: 403 });
    }

    const supabase = getSupabaseAdmin();

    if (transactionStatus === "settlement" || transactionStatus === "capture") {
      await markTransactionPaid(supabase, orderId);
    } else if (transactionStatus === "expire") {
      await supabase
        .from("kas_transactions")
        .update({ status: "expired" })
        .eq("order_id", orderId);
    } else if (
      transactionStatus === "cancel" ||
      transactionStatus === "deny"
    ) {
      await supabase
        .from("kas_transactions")
        .update({ status: "failed" })
        .eq("order_id", orderId);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
