import { NextResponse } from "next/server";
import { getStates, supabase } from "@/lib/supabase";

export async function GET() {
  if (!supabase) {
    return NextResponse.json({ ok: false, supabase: false, statesLoaded: 0 }, { status: 503 });
  }

  try {
    const states = await getStates();
    return NextResponse.json({ ok: true, supabase: true, statesLoaded: states.length });
  } catch {
    return NextResponse.json({ ok: false, supabase: false, statesLoaded: 0 }, { status: 503 });
  }
}
