import { readFileSync } from "fs";
import { analyze } from "../lib/engine";
import { buildBrief, buildQuestions, questionsToText, visibleItems } from "../lib/derive";
import { verifyClaims, valuesSupported } from "../lib/verify";
import { parseClaims } from "../lib/llm";
import { SAMPLES } from "../lib/samples";

let fail = 0;
const ok = (c: boolean, msg: string) => {
  if (!c) {
    fail++;
    console.log("FAIL:", msg);
  }
};

// 1. Invariants on every labelled case: every quote is exact text from the request, and nothing crashes.
const gold = JSON.parse(readFileSync(new URL("../tests/gold-set.json", import.meta.url), "utf8"));
let quotes = 0;
for (const c of gold.cases) {
  if (!c.text || c.skipUntilReplaced) continue;
  const a = analyze(c.text);
  for (const i of a.items) {
    if (i.quote) {
      quotes++;
      ok(c.text.slice(i.start, i.end) === i.quote, `case ${c.id}: span does not match quote ${i.quote}`);
      ok(c.text.includes(i.quote), `case ${c.id}: quote not in text ${i.quote}`);
    }
    ok(!(i.status === "CONFIRMED" && !i.quote), `case ${c.id}: CONFIRMED without quote (${i.text})`);
  }
  // spans of visible items never overlap
  const sp = visibleItems(a.items).filter((i) => !i.slotId && i.start !== undefined && i.status !== "MISSING").sort((x, y) => x.start! - y.start!);
  for (let k = 1; k < sp.length; k++) ok(sp[k].start! >= sp[k - 1].end!, `case ${c.id}: overlapping spans`);
}
console.log(`checked ${quotes} quotes over ${gold.cases.length} cases`);

// 2. Expected quotes from the gold set: how many does the engine reproduce with the right status?
let exp = 0, hit = 0;
for (const c of gold.cases) {
  if (!c.text || c.skipUntilReplaced) continue;
  const a = analyze(c.text);
  for (const e of c.expected ?? []) {
    if (!e.quotes?.length || e.status === "MISSING") continue;
    exp++;
    const f = a.items.find((i) => i.quote && e.quotes.some((q: string) => i.quote!.toLowerCase().includes(q.toLowerCase()) || q.toLowerCase().includes(i.quote!.toLowerCase())));
    if (f && f.status === e.status) hit++;
  }
}
console.log(`gold quote+status agreement (development metric, not a claim): ${hit}/${exp}`);

// 3. Worked example from the proposal.
const s = SAMPLES[0].text;
const a = analyze(s);
const by = (l: string) => a.items.find((i) => i.label === l || i.text.startsWith(l));
ok(a.typeId === "ecommerce", "type should be ecommerce");
ok(by("Main deliverable")?.status === "CONFIRMED", "deliverable confirmed");
ok(by("Online payments")?.status === "CONFIRMED", "payments confirmed");
ok(by("Payment provider")?.status === "MISSING" && by("Payment provider")?.raisedBy === "payment gateway", "provider missing, raised by payment gateway");
ok(by("Deadline")?.status === "UNCLEAR", "deadline unclear (before Pongal)");
ok(a.items.some((i) => i.quote === "modern" && i.status === "UNCLEAR"), "modern unclear");
ok(a.items.some((i) => i.quote === "next week" && i.status === "UNCLEAR"), "next week unclear");
ok(by("Number of products")?.status === "MISSING", "products missing");
console.log("\n--- sample 1 brief ---\n" + buildBrief(a, a.items));
console.log("--- questions ---\n" + questionsToText(buildQuestions(a.items)));
for (const smp of SAMPLES.slice(1)) {
  const r = analyze(smp.text);
  console.log(`\n=== ${smp.name} -> ${r.typeName}`);
  for (const i of visibleItems(r.items)) console.log(`  [${i.status}] ${i.text || i.label}${i.raisedBy ? "  <- " + i.raisedBy : ""}`);
}

// 4. Verification code.
const t = "We need a shop. Budget is 500 dollars.";
const v = verifyClaims(t, [
  { label: "Shop", kind: "Deliverable", status: "CONFIRMED", quote: "need a shop" },
  { label: "Budget 900", kind: "Budget", status: "CONFIRMED", quote: "500 dollars" },
  { label: "Invented", kind: "Other", status: "CONFIRMED", quote: "payment by UPI" },
]);
ok(v.ok.length === 2 && v.dropped === 1, "invented quote dropped");
ok(v.ok[1].status === "UNCLEAR" && v.demoted === 1, "wrong number demoted");
ok(valuesSupported("Budget 500", "500 dollars"), "number supported");
ok(parseClaims({ claims: [{ label: "x", kind: "Bogus", status: "CONFIRMED", quote: "q" }, { nope: 1 }] }).length === 1, "schema keeps valid, drops invalid");

console.log(fail ? `\n${fail} FAILURES` : "\nall checks passed");
process.exit(fail ? 1 : 0);
