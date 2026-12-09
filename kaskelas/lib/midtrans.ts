import crypto from "crypto";

export const WEEKLY_FEE = 5000;

export function getMidtransBaseUrl(): string {
  return process.env.MIDTRANS_IS_PRODUCTION === "true"
    ? "https://api.midtrans.com"
    : "https://api.sandbox.midtrans.com";
}

export function getMidtransAuthHeader(): string {
  const serverKey = process.env.MIDTRANS_SERVER_KEY;
  if (!serverKey) {
    throw new Error("MIDTRANS_SERVER_KEY belum diisi.");
  }
  return `Basic ${Buffer.from(`${serverKey}:`).toString("base64")}`;
}

export function verifyMidtransSignature(
  orderId: string,
  statusCode: string,
  grossAmount: string,
  signatureKey: string
): boolean {
  const serverKey = process.env.MIDTRANS_SERVER_KEY;
  if (!serverKey) return false;
  const expected = crypto
    .createHash("sha512")
    .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
    .digest("hex");
  return expected === signatureKey;
}

export async function markTransactionPaid(
  supabase: ReturnType<typeof import("./supabaseAdmin").getSupabaseAdmin>,
  orderId: string
) {
  const { data: tx, error: fetchErr } = await supabase
    .from("kas_transactions")
    .select("*")
    .eq("order_id", orderId)
    .single();

  if (fetchErr || !tx) {
    throw new Error(`Transaksi ${orderId} tidak ditemukan.`);
  }

  const now = new Date().toISOString();

  if (tx.status !== "paid") {
    const { error: updateErr } = await supabase
      .from("kas_transactions")
      .update({ status: "paid", paid_at: now })
      .eq("order_id", orderId);

    if (updateErr) {
      throw new Error(updateErr.message);
    }
  }

  const weeks: string[] = Array.isArray(tx.weeks) ? tx.weeks : [];
  if (weeks.length > 0) {
    const rows = weeks.map((weekKey) => ({
      month_key: tx.month_key,
      npm: tx.npm,
      week_key: weekKey,
      order_id: orderId,
      amount: WEEKLY_FEE,
      paid_at: now,
    }));

    const { error: upsertErr } = await supabase
      .from("kas_payments")
      .upsert(rows, { onConflict: "month_key,npm,week_key" });

    if (upsertErr) {
      throw new Error(upsertErr.message);
    }
  }

  return tx;
}
