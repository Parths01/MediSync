import {test,expect,type Page} from "@playwright/test";
import {readFile} from "node:fs/promises";
const base=process.env.MEDISYNC_TEST_URL||"http://localhost:5173";
const password=process.env.DEMO_PASSWORD;
test.setTimeout(100_000);
test.use({acceptDownloads:true});
async function login(page:Page,role:"super_admin"|"support_executive"){
 if(!password)throw Error("DEMO_PASSWORD required; synthetic fixture only.");
 page.setDefaultTimeout(15_000);page.setDefaultNavigationTimeout(15_000);
 await page.goto(base+"/login");
 await page.getByLabel("Email address",{exact:true}).fill(role+"@demo.invalid");
 await page.getByLabel("Password",{exact:true}).fill(password);
 await page.getByRole("button",{name:"Sign in",exact:true}).click();
 await expect(page.getByText("Demo workspace. Do not enter real patient information.")).toBeVisible();
}
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
test("synthetic administrator aggregate reports filter real date ranges and export CSV PDF XLSX",async({page})=>{
 await login(page,"super_admin");await page.goto(base+"/dashboard/audit");
 const report=page.getByRole("region",{name:"Administrative reports"});
 await expect(report).toBeVisible();
 const from=report.getByLabel("From (IST)",{exact:true}),to=report.getByLabel("To (IST)",{exact:true});
 await from.fill("2020-01-01");await to.fill("2020-03-01");await report.getByRole("button",{name:"Apply date range"}).click();
 await expect(report.getByRole("alert")).toContainText("1 to 31 days");
 const date=today();
 await from.fill(date);await to.fill(date);
 const response=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/admin/reports"&&r.request().method()==="GET");
 await report.getByRole("button",{name:"Apply date range"}).click();
 const res=await response;expect(res.ok()).toBeTruthy();
 const data=(await res.json()).data;expect(data.from).toBe(date);expect(data.to).toBe(date);expect(data.basis).toBe("createdAt_currentStatus");
 await expect(report.getByText(`Showing ${date} to ${date} (IST).`)).toBeVisible();
 for(const format of ["csv","pdf","xlsx"] as const){
  const wait=page.waitForEvent("download");await report.getByRole("button",{name:"Download report "+format.toUpperCase()}).click();const file=await wait;
  expect(file.suggestedFilename()).toBe("medisync-synthetic-aggregate."+format);
  const bytes=await readFile((await file.path())!);
  if(format==="pdf")expect(bytes.subarray(0,5).toString()).toBe("%PDF-");
  else if(format==="xlsx")expect(bytes.subarray(0,2).toString()).toBe("PK");
  else expect(bytes.length).toBeGreaterThan(20);
 }
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
test("support worker views actual scoped aggregate analytics but not administration exports",async({page})=>{
 await login(page,"support_executive");await page.goto(base+"/dashboard/support-queue");
 const report=page.getByRole("region",{name:"Support queue analytics"});await expect(report).toBeVisible();
 const date=today();await report.getByLabel("From (IST)",{exact:true}).fill(date);await report.getByLabel("To (IST)",{exact:true}).fill(date);
 const response=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/support-workflow/analytics"&&r.request().method()==="GET");
 await report.getByRole("button",{name:"Apply date range"}).click();const res=await response;
 expect(res.ok()).toBeTruthy();const data=(await res.json()).data;
 expect(data.from).toBe(date);expect(data.basis).toBe("createdAt_currentStatus");
 await expect(report.getByText("Total inquiries",{exact:true})).toBeVisible();
 await expect(report.getByText(`Showing ${date} to ${date} (IST).`)).toBeVisible();
 await expect(page.getByRole("button",{name:"Download report CSV",exact:true})).toHaveCount(0);
 const forbidden=await page.request.get(base+`/api/v1/admin/reports?from=${date}&to=${date}`);
 expect(forbidden.status()).toBe(403);
});
