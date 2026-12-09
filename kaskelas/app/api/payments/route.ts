import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export async function GET(request: NextRequest) {
  try {
    const month = request.nextUrl.searchParams.get("month");
    if (!month || !/^\d{4}-\d{2}$/.test(month)) {
      return NextResponse.json(
        { error: "Parameter month (YYYY-MM) tidak valid." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("kas_payments")
      .select("npm, week_key")
      .eq("month_key", month);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const record: Record<string, Record<string, boolean>> = {};
    for (const row of data ?? []) {
      if (!record[row.npm]) {
        record[row.npm] = {};
      }
      record[row.npm][row.week_key] = true;
    }

    return NextResponse.json({ month, payments: record });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
