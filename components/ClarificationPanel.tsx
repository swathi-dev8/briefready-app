"use client";
import {useState} from "react";
import type {Item} from "@/lib/types";
import {buildQuestions} from "@/lib/derive";
export default function ClarificationPanel({items,onAnswer}:{items:Item[];onAnswer:(id:string,answer:string)=>void}) {
  const [answers,setAnswers]=useState<Record<string,string>>({});
  const questions=buildQuestions(items);
  return <section className="border border-dark-outline-variant rounded-md p-gutter-md flex flex-col gap-gutter-md" aria-label="Record client answers">
    <div>
      <h3 className="font-title text-title-sm text-dark-on-surface">Record client answers</h3>
      <p className="text-body-sm text-dark-on-surface-variant">When the client replies, select or enter their answer. Confirm only responses the client actually gave. The brief and remaining questions update automatically unless you edited their text manually.</p>
    </div>
    {questions.length===0?<p role="status" className="text-body-sm text-dark-primary">No outstanding questions in the current review.</p>:questions.map((q,index)=>{
      const item=items.find(x=>x.id===q.id);
      const value=answers[q.id]??"";
      return <div className="border-t border-dark-outline-variant pt-gutter-sm flex flex-col gap-gutter-xs" key={q.id} data-testid={`question-${q.id}`}>
        <label htmlFor={`answer-${q.id}`} className="text-body-md text-dark-on-surface">{index+1}. {q.text}</label>
        {item?.clarification&&<p className="text-body-sm text-dark-on-surface-variant">Last recorded answer: {item.clarification}</p>}
        {!!q.options?.length&&<div className="flex flex-wrap gap-gutter-xs">{q.options.map((option)=><button type="button" key={option} aria-pressed={value===option}
          className="rounded border border-dark-outline-variant px-gutter-sm py-gutter-xs text-body-sm hover:border-dark-primary aria-pressed:border-dark-primary aria-pressed:text-dark-primary"
          onClick={()=>setAnswers(old=>({...old,[q.id]:option}))}>{option}</button>)}</div>}
        <textarea id={`answer-${q.id}`} rows={2} maxLength={1000} value={value} placeholder="Actual client answer or clarification"
          className="w-full rounded bg-dark-surface border border-dark-outline-variant p-gutter-sm text-body-md text-dark-on-surface focus:border-dark-primary"
          onChange={e=>setAnswers(old=>({...old,[q.id]:e.target.value}))}/>
        <button type="button" disabled={!value.trim()} onClick={()=>{onAnswer(q.id,value);setAnswers(old=>({...old,[q.id]:""}));}}
          className="self-start rounded bg-dark-primary text-dark-on-primary px-gutter-md py-gutter-xs disabled:opacity-50">Record answer</button>
      </div>
    })}
  </section>
}
