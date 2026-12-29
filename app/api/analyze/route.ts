import { NextRequest, NextResponse } from "next/server";
import { runPipeline } from "@/lib/pipeline";
import { TYPES } from "@/lib/checklists";

export const maxDuration = 60;

const hits = new Map<string, number[]>();

function limited(ip: string) {
  const now = Date.now();
  if(hits.size>1000) { for(const [id,ts] of hits) if(!ts.some(t=>now-t<60000)) hits.delete(id); if(hits.size>1000) hits.delete(hits.keys().next().value!); }
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 20;
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (limited(ip)) return NextResponse.json({ error: "Too many requests. Please wait a minute." }, { status: 429 });
  const length=Number(req.headers.get("content-length")??0);
  if(length>65536)return NextResponse.json({error:"Request body too large."},{status:413});
  let body: { text?: unknown; type?: unknown; useModel?: unknown };
  try {
    body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Invalid body");
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const text = typeof body.text === "string" ? body.text.replace(/\r\n/g, "\n").trim() : "";
  if (text.length < 10) return NextResponse.json({ error: "Please paste a project request (at least a sentence)." }, { status: 400 });
  if (text.length > 8000) return NextResponse.json({ error: "That is too long. Please keep it under 8000 characters." }, { status: 400 });
  const type = typeof body.type === "string" && TYPES.some((t) => t.id === body.type) ? body.type : undefined;
  try {
    const a = await runPipeline(text, type, body.useModel !== false);
    return NextResponse.json(a);
  } catch {
    return NextResponse.json({ error: "Something went wrong while analysing. Please try again." }, { status: 500 });
  }
}
