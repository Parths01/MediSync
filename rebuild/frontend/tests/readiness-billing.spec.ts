import {test,expect,type Page} from "@playwright/test";
import {readFile} from "node:fs/promises";
const base=process.env.MEDISYNC_TEST_URL||"http://localhost:5173";
const password=process.env.DEMO_PASSWORD;
test.setTimeout(90_000);
test.use({trace:"off",screenshot:"off",video:"off",acceptDownloads:true});
async function login(page:Page){
 if(!password)throw Error("DEMO_PASSWORD required; synthetic fixture only.");
 page.setDefaultTimeout(15_000);page.setDefaultNavigationTimeout(15_000);
 await page.goto(base+"/login");
 await page.getByLabel("Email address",{exact:true}).fill("patient@demo.invalid");
 await page.getByLabel("Password",{exact:true}).fill(password);
 await page.getByRole("button",{name:"Sign in",exact:true}).click();
 await expect(page.getByText("Demo workspace. Do not enter real patient information.")).toBeVisible();
}
test("owner training readiness persists stable non-bearer ID and private checklist PDF",async({page})=>{
 await login(page);await page.goto(base+"/dashboard/passport");
 const card=page.getByRole("region",{name:"Readiness checklist and training card"});
 await expect(card).toBeVisible();
 const create=card.getByRole("button",{name:"Create training card",exact:true});
 await expect(card.getByRole("button",{name:"Refresh readiness"})).toBeEnabled();
 if(await create.isVisible()){
   await expect(create).toBeDisabled();
   await card.getByRole("checkbox",{name:"I understand this is a fictional training card only."}).check();
   const response=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/demo-readiness"&&r.request().method()==="POST");
   await create.click();expect((await response).ok()).toBeTruthy();
 }
 const idElement=card.getByText(/^TRAINING-[a-fA-F0-9]+$/);
 await expect(idElement).toBeVisible();
 const id=await idElement.textContent();
 const checklist=card.getByRole("form",{name:"Readiness checklist"});
 await checklist.getByRole("checkbox",{name:/I know that 112/}).check();
 await checklist.getByRole("checkbox",{name:/I know how to contact/}).uncheck();
 await checklist.getByRole("checkbox",{name:/I understand this demo cannot/}).check();
 const response=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/demo-readiness"&&r.request().method()==="PATCH");
 await checklist.getByRole("button",{name:"Save readiness checklist"}).click();expect((await response).ok()).toBeTruthy();
 await expect(card.getByText("Checklist confirmed: 2 of 3")).toBeVisible();
 await page.reload();await expect(idElement).toHaveText(id!);
 await expect(checklist.getByRole("checkbox",{name:/I know that 112/})).toBeChecked();
 await expect(checklist.getByRole("checkbox",{name:/I know how to contact/})).not.toBeChecked();
 await expect(checklist.getByRole("checkbox",{name:/I understand this demo cannot/})).toBeChecked();
 const pending=page.waitForEvent("download");await card.getByRole("button",{name:"Download training card PDF"}).click();const file=await pending;
 expect(file.suggestedFilename()).toBe("medisync-training-readiness-card.pdf");
 expect((await readFile((await file.path())!)).subarray(0,5).toString()).toBe("%PDF-");
});
test("real synthetic payment practice feeds redacted training ledger and private export",async({page})=>{
 await login(page);await page.goto(base+"/dashboard/integrations");
 const ledger=page.getByRole("region",{name:"Training outcome ledger"});
 await expect(ledger).toBeVisible();
 await page.getByRole("checkbox",{name:/I understand this is a randomized local practice outcome/}).check();
 const response=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/integrations/payments/demo"&&r.request().method()==="POST");
 await page.getByRole("button",{name:"Run payment simulation",exact:true}).click();const made=await response;expect(made.ok()).toBeTruthy();
 const payload=await made.json();const item=payload.data??payload;
 expect(item.reference).toBeTruthy();
 await ledger.getByRole("button",{name:"Refresh training ledger"}).click();
 await expect(ledger.getByRole("row").filter({hasText:item.reference})).toBeVisible();
 const row=ledger.getByRole("row").filter({hasText:item.reference});
 const pending=page.waitForEvent("download");await row.getByRole("button",{name:`Download training statement PDF for ${item.reference}`}).click();const pdf=await pending;
 expect(pdf.suggestedFilename()).toBe("medisync-training-payment-statement.pdf");expect((await readFile((await pdf.path())!)).subarray(0,5).toString()).toBe("%PDF-");
 const csvWait=page.waitForEvent("download");await ledger.getByRole("button",{name:"Download training ledger CSV"}).click();const csv=await csvWait;
 expect(csv.suggestedFilename()).toBe("medisync-training-payment-report.csv");expect((await readFile((await csv.path())!)).toString()).toContain(item.reference);
 await page.reload();await expect(row).toBeVisible();
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
