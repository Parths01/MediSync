import {test,expect,type Page} from "@playwright/test";
import {readFile} from "node:fs/promises";
const base=process.env.MEDISYNC_TEST_URL||"http://localhost:5173",password=process.env.DEMO_PASSWORD,headers={Origin:new URL(base).origin};
const date=()=>new Date(Date.now()+19800000).toISOString().slice(0,10);
test.setTimeout(120_000);test.use({trace:"off",screenshot:"off",video:"off",acceptDownloads:true});
async function login(page:Page,email:string){if(!password)throw Error("DEMO_PASSWORD required; synthetic fixtures only.");page.setDefaultTimeout(15_000);page.setDefaultNavigationTimeout(15_000);await page.goto(base+"/login");await page.getByLabel("Email address",{exact:true}).fill(email);await page.getByLabel("Password",{exact:true}).fill(password);await page.getByRole("button",{name:"Sign in",exact:true}).click();await expect(page.getByRole("navigation",{name:"Workspace navigation"})).toBeVisible()}
async function nav(page:Page,name:string){await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("link",{name,exact:true}).click()}
test("own fictional invoice lifecycle, randomized conditional refund and private document/report exports",async({page,browser})=>{
 await login(page,"patient@demo.invalid");await nav(page,"Integration status");
 const panel=page.getByRole("region",{name:"Training invoice exercises"}),form=panel.getByRole("form",{name:"Create fictional invoice exercise"});
 await expect(form.getByRole("button",{name:"Create fictional invoice exercise"})).toBeDisabled();await form.getByRole("checkbox").check();
 const root="/api/v1/demo-training-invoices",created=page.waitForResponse(r=>new URL(r.url()).pathname===root&&r.request().method()==="POST");
 await form.getByRole("button",{name:"Create fictional invoice exercise"}).click();const r=await created;expect(r.ok()).toBeTruthy();const invoice=(await r.json()).data;expect(invoice.status).toBe("PENDING");expect(invoice.line.totalPaise).toBe(10000);
 const row=panel.getByRole("article",{name:"Fictional invoice "+invoice.id,exact:true});await expect(row.getByRole("heading",{name:invoice.reference,exact:true})).toBeVisible();await expect(row.getByText("Pending",{exact:true})).toBeVisible();
 const transition=row.getByRole("form",{name:"Confirm fictional invoice transition"});await transition.getByRole("checkbox").check();
 const attempted=page.waitForResponse(r=>new URL(r.url()).pathname===root+"/"+invoice.id+"/attempt"&&r.request().method()==="POST");
 await transition.getByRole("button",{name:"Run invoice payment exercise"}).click();const attempt=await attempted;expect(attempt.ok()).toBeTruthy();const outcome=(await attempt.json()).data;expect(["SUCCEEDED","DECLINED"]).toContain(outcome.status);
 expect(outcome.payment).toBeTruthy();
 const repeated=await page.request.post(base+root+"/"+invoice.id+"/attempt",{headers,data:{confirmedTraining:true}});expect(repeated.status()).toBe(409);
 if(outcome.status==="SUCCEEDED"){await expect(row.getByText("Succeeded",{exact:true})).toBeVisible();await transition.getByRole("checkbox").check();await transition.getByRole("button",{name:"Record fictional refund"}).click();await expect(row.getByText("Refunded",{exact:true})).toBeVisible();}
 else{await expect(row.getByText("Declined",{exact:true})).toBeVisible();await expect(row.getByRole("button",{name:"Record fictional refund"})).toHaveCount(0)}
 const wait=page.waitForEvent("download");await row.getByRole("button",{name:"Download fictional invoice document PDF"}).click();const pdf=await wait;expect(pdf.suggestedFilename()).toBe("medisync-fictional-invoice-document.pdf");expect((await readFile((await pdf.path())!)).subarray(0,5).toString()).toBe("%PDF-");
 const csvWait=page.waitForEvent("download");await panel.getByRole("button",{name:"Download fictional invoice report CSV"}).click();const csv=await csvWait;expect(csv.suggestedFilename()).toBe("medisync-fictional-invoice-report.csv");expect((await readFile((await csv.path())!)).toString()).toContain(invoice.reference);
 await page.reload();await expect(row.getByText(outcome.status==="SUCCEEDED"?"Refunded":"Declined",{exact:true})).toBeVisible();
 const other=await browser.newContext();try{const second=await other.newPage();await login(second,"verification_patient@demo.invalid");expect((await second.request.get(base+root+"/"+invoice.id+"/document.pdf")).status()).toBe(404)}finally{await other.close().catch(()=>{})}
});
test("scoped hospital actual ward allocation and branch report export parity",async({page})=>{
 await login(page,"hospital_admin@demo.invalid");await nav(page,"Hospital intake");
 const orgs=await page.request.get(base+"/api/v1/demo-hospital-admin/organizations");expect(orgs.ok()).toBeTruthy();const org=(await orgs.json()).data[0];expect(org).toBeTruthy();
 const name="Demo Branch Report "+Date.now(),newBranch=await page.request.post(base+"/api/v1/demo-hospital-admin/"+org.id+"/branches",{headers,data:{label:name,city:"Pune"}});expect(newBranch.ok()).toBeTruthy();const id=(await newBranch.json()).data.id;
 const panel=page.getByRole("region",{name:"Explicit branch allocation and reporting"});
 const reportPath="/api/v1/demo-hospital-branch-reports/"+org.id,reportQuery="?from="+date()+"&to="+date(),initial=await page.request.get(base+reportPath+reportQuery);expect(initial.ok()).toBeTruthy();const start=(await initial.json()).data;const ward=start.resources.wards.find((w:{branchId:number|null})=>w.branchId===null);expect(ward).toBeTruthy();
 try{
  await panel.getByRole("button",{name:"Refresh branch report"}).click();const branch=panel.getByRole("article",{name:"Branch report "+id,exact:true});await expect(branch.getByRole("heading",{name,exact:true})).toBeVisible();
  await panel.getByRole("button",{name:"Open resource allocations"}).click();
  const allocation=panel.getByRole("article",{name:"Branch allocation ward "+ward.id,exact:true});await allocation.getByLabel("Explicit training branch").selectOption(String(id));await allocation.getByRole("checkbox").check();
  const changed=page.waitForResponse(r=>new URL(r.url()).pathname===reportPath+"/allocations/ward/"+ward.id&&r.request().method()==="PATCH");
  await allocation.getByRole("button",{name:"Save explicit allocation"}).click();expect((await changed).ok()).toBeTruthy();await expect(allocation).toContainText("Current allocation: "+name);
  const refreshed=await page.request.get(base+reportPath+reportQuery);expect(refreshed.ok()).toBeTruthy();const actual=(await refreshed.json()).data;expect(actual.branches.find((b:{branchId:number})=>String(b.branchId)===String(id)).counts.wards).toBe(1);
  const metrics=branch.locator("dl").first();await expect(metrics.getByText("Wards",{exact:true}).locator("..").locator("dd")).toHaveText("1");
  for(const format of ["csv","pdf","xlsx"] as const){const waiting=page.waitForEvent("download");await panel.getByRole("button",{name:"Download branch report "+format.toUpperCase()}).click();const file=await waiting;expect(file.suggestedFilename()).toBe("medisync-synthetic-branch-report."+format);const bytes=await readFile((await file.path())!);if(format==="csv")expect(bytes.toString()).toContain("Branch "+id);else if(format==="pdf")expect(bytes.subarray(0,5).toString()).toBe("%PDF-");else expect(bytes.subarray(0,2).toString()).toBe("PK")}
 }finally{await page.request.patch(base+reportPath+"/allocations/ward/"+ward.id,{headers,data:{branchId:ward.branchId,confirmedTraining:true}}).catch(()=>{})}
});
test("admin report displays actual daily creation, training states and current local data observation",async({page})=>{
 await login(page,"super_admin@demo.invalid");await nav(page,"Audit summary");
 const admin=page.getByRole("region",{name:"Administrative reports"}),growth=admin.getByRole("region",{name:"Actual synthetic creation trends"}),health=admin.getByRole("region",{name:"Current local system observation"});
 await expect(growth).toBeVisible();await expect(health.getByText("Reachable",{exact:true})).toBeVisible();
 const response=await page.request.get(base+"/api/v1/admin/reports?from="+date()+"&to="+date());expect(response.ok()).toBeTruthy();const data=(await response.json()).data;
 expect(data.from).toBe(date());expect(data.to).toBe(date());expect(data.growth.length).toBe(1);expect(data.growth[0].date).toBe(date());const row=growth.getByRole("rowheader",{name:date(),exact:true}).locator("..");await expect(row).toBeVisible();await expect(row.getByRole("cell").nth(3)).toHaveText(String(data.growth[0].invoiceExercisesCreated));
 const state=admin.getByRole("region",{name:"Fictional financial exercise aggregates"});await expect(state.getByText("Pending invoice exercises",{exact:true})).toBeVisible();
 const wait=page.waitForEvent("download");await admin.getByRole("button",{name:"Download report CSV"}).click();const file=await wait;const text=(await readFile((await file.path())!)).toString();expect(text).toContain("invoiceExercisesCreated");expect(text).toContain("systemHealth");expect(text).toContain("invoiceState");
});
