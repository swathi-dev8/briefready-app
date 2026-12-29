import {test,expect} from "@playwright/test";
test("empty request is rejected; rule-based analysis produces an editable brief",async({page})=>{
  await page.goto("/app");
  await page.getByRole("button",{name:"Analyse request"}).click();
  await expect(page.getByText("Please paste a project request", {exact:false})).toContainText("Please paste");
  await page.getByRole("textbox",{name:"Client request",exact:true}).fill("I need an e-commerce website for handmade candles with a payment gateway. It should look modern.");
  await page.getByRole("button",{name:"Analyse request"}).click();
  await expect(page.getByRole("heading",{name:"Original client message"})).toBeVisible();
  await page.getByRole("tab",{name:"Draft brief"}).click();
  await expect(page.getByRole("textbox",{name:"Draft brief"})).toHaveValue(/handmade candles/);
  await expect(page.getByRole("textbox",{name:"Draft brief"})).toHaveValue(/To be confirmed/);
});
test("manual edits and checklist ticks survive refresh",async({page})=>{
  await page.goto("/app");
  await page.getByRole("textbox",{name:"Client request",exact:true}).fill("Need a website for my dental clinic, including a contact page.");
  await page.getByRole("button",{name:"Analyse request"}).click();
  await expect(page.getByRole("heading",{name:"Original client message"})).toBeVisible();
  await page.getByRole("tab",{name:"Draft brief"}).click();
  await page.getByRole("textbox",{name:"Draft brief"}).fill("My edited brief");
  await page.getByRole("tab",{name:/Client questions/}).click();
  await page.getByRole("textbox",{name:"Questions for the client"}).fill("My edited question");
  await page.getByRole("tab",{name:"Checklist"}).click();
  const tick=page.getByRole("checkbox").first();
  await tick.check();
  await expect(tick).toBeChecked();
  await page.reload();
  await expect(page.getByRole("heading",{name:"Original client message"})).toBeVisible();
  await page.getByRole("tab",{name:"Checklist"}).click();
  await expect(page.getByRole("checkbox").first()).toBeChecked();
  await page.getByRole("tab",{name:"Draft brief"}).click();
  await expect(page.getByRole("textbox",{name:"Draft brief"})).toHaveValue("My edited brief");
  await page.getByRole("tab",{name:/Client questions/}).click();
  await expect(page.getByRole("textbox",{name:"Questions for the client"})).toHaveValue("My edited question");
});
test("client answer unblocks dependent decisions and updates the draft",async({page})=>{
  await page.goto("/app");
  await page.getByRole("textbox",{name:"Client request",exact:true}).fill("I need an e-commerce website for my candles.");
  await page.getByRole("button",{name:"Analyse request"}).click();
  await expect(page.getByRole("heading",{name:"Original client message"})).toBeVisible();
  await page.getByRole("tab",{name:/Client questions/}).click();
  const panel=page.getByRole("region",{name:"Record client answers"});
  const question=panel.getByTestId(/^question-/).filter({hasText:"Should customers pay online at checkout?"});
  await question.getByRole("button",{name:"Yes, online payment",exact:true}).click();
  await question.getByRole("button",{name:"Record answer"}).click();
  await expect(panel.getByText(/Which payment provider do you prefer\?/)).toBeVisible();
  await page.getByRole("tab",{name:"Draft brief"}).click();
  await expect(page.getByRole("textbox",{name:"Draft brief"})).toHaveValue(/Clarifications \/ edits recorded by you/);
  await expect(page.getByRole("textbox",{name:"Draft brief"})).toHaveValue(/Yes, online payment/);
});
test("API rejects malformed and empty bodies",async({request})=>{
  for(const data of [null,[],{}, {text:""}]){
    const res=await request.post("/api/analyze",{data:JSON.stringify(data),headers:{"Content-Type":"application/json"}});
    expect(res.status()).toBe(400);
  }
});
