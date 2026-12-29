import {readFileSync,writeFileSync} from "node:fs";
import {analyze} from "../lib/engine";
import {runPipeline} from "../lib/pipeline";
import {proposePlainClaims} from "../lib/llm";

type Expected={status:string;quotes?:string[]};
type TestCase={id:number;text?:string;skipUntilReplaced?:boolean;expected?:Expected[]};
type Candidate={status:string;quote?:string};
const source=JSON.parse(readFileSync(new URL("../tests/gold-set.json",import.meta.url),"utf8")) as {cases:TestCase[]};
const eligible=source.cases.filter(c=>c.text&&!c.skipUntilReplaced);
function grade(c:TestCase,items:Candidate[]){
  let hits=0,total=0,quotes=0,valid=0;
  for(const e of c.expected??[]) {
    if(!e.quotes?.length||e.status==="MISSING")continue;
    total++;
    const f=items.find(i=>i.quote&&e.quotes!.some(q=>i.quote!.toLowerCase().includes(q.toLowerCase())||q.toLowerCase().includes(i.quote!.toLowerCase())));
    if(f?.status===e.status)hits++;
  }
  for(const i of items)if(i.quote){quotes++;if(c.text!.includes(i.quote))valid++;}
  return {hits,total,quotes,valid};
}
const sum=(all:ReturnType<typeof grade>[])=>all.reduce((x,y)=>({hits:x.hits+y.hits,total:x.total+y.total,quotes:x.quotes+y.quotes,valid:x.valid+y.valid}),{hits:0,total:0,quotes:0,valid:0});
async function main(){
  const rule=sum(eligible.map(c=>grade(c,analyze(c.text!).items)));
  const report={datasetCases:source.cases.length,executedCases:eligible.length,rule,
    priorRound2:{hits:39,total:81}, limitations:"Partial development annotations only; quote matching is permissive. Not a full accuracy or false-confirmed measure. No live model results included."};
  console.log(JSON.stringify(report,null,2));
  writeFileSync(new URL("../tests/evaluation-results.json",import.meta.url),JSON.stringify(report,null,2)+"\n");
  if(process.argv.includes("--live")){
    const key=process.env.GEMINI_API_KEY;
    if(!key)throw new Error("Set GEMINI_API_KEY before running live evaluation.");
    const limit=Math.max(1,Math.min(eligible.length,Number(process.argv.find(a=>a.startsWith("--limit="))?.split("=")[1])||3));
    const results=[];let fallbackRuns=0;
    for(const c of eligible.slice(0,limit)){
      try{
        const basic=await proposePlainClaims(c.text!,key);
        const hybrid=await runPipeline(c.text!);
        if(hybrid.stats.mode!=="model+rules")fallbackRuns++;
        results.push({caseId:c.id,baseline:grade(c,basic),hybrid:grade(c,hybrid.items),mode:hybrid.stats.mode});
      }catch(e){results.push({caseId:c.id,error:e instanceof Error?e.message:"Request failed"});}
    }
    const completed=results.filter((r):r is {caseId:number;baseline:ReturnType<typeof grade>;hybrid:ReturnType<typeof grade>;mode:"rules"|"model+rules"}=>"baseline" in r);
    const live={requested:limit,completed:completed.length,fallbackRuns,baseline:sum(completed.map(r=>r.baseline)),hybrid:sum(completed.map(r=>r.hybrid)),cases:results,limitations:report.limitations.replace("No live model results included.","Only this sample; fallback runs included and separately counted.")};
    console.log(JSON.stringify(live,null,2));
    writeFileSync(new URL("../tests/live-evaluation-results.json",import.meta.url),JSON.stringify(live,null,2)+"\n");
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
