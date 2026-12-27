import {test,expect,type Page} from "@playwright/test";
const base=process.env.MEDISYNC_TEST_URL||"http://localhost:5173";
const password=process.env.DEMO_PASSWORD;
const headers={Origin:new URL(base).origin};
const date=(offset=0)=>new Date(Date.now()+19800000+offset*86400000).toISOString().slice(0,10);
test.setTimeout(100_000);
test.use({trace:"off",screenshot:"off",video:"off"});
async function login(page:Page,role:"patient"|"doctor"){
 if(!password)throw Error("DEMO_PASSWORD required; synthetic fixtures only.");
 page.setDefaultTimeout(15_000);page.setDefaultNavigationTimeout(15_000);
 await page.goto(base+"/login");await page.getByLabel("Email address",{exact:true}).fill(role+"@demo.invalid");
 await page.getByLabel("Password",{exact:true}).fill(password);await page.getByRole("button",{name:"Sign in",exact:true}).click();
 await expect(page.getByText("Demo workspace. Do not enter real patient information.")).toBeVisible();
}
test("private demo failed-signin alert, bounded new-signin lock, own-session unlock and read status",async({page,browser})=>{
 await login(page,"doctor");await page.goto(base+"/dashboard/security");
 const panel=page.getByRole("region",{name:"Private demo security alerts"});
 await expect(panel).toBeVisible();
 const separate=await browser.newContext();
 try{
  const get=async()=>{const res=await page.request.get(base+"/api/v1/demo-security");expect(res.ok()).toBeTruthy();return (await res.json()).data};
  const prior=await get();expect(prior.failedCount).toBe(0);
  for(let i=0;i<5;i++){
   const attempt=await separate.request.post(base+"/api/v1/auth/login",{headers,data:{email:"doctor@demo.invalid",password:"FictionalInvalidFixtureValue"}});
   expect(attempt.status()).toBe(401);expect((await attempt.json()).message).toBe("Invalid email or password");
  }
  const locked=await get();expect(locked.failedCount).toBe(5);expect(locked.lockedUntil).toBeTruthy();const alert=locked.alerts.find((a:{kind:string;readAt:string|null})=>a.kind==="REPEATED_FAILED_SIGNIN"&&!a.readAt);expect(alert).toBeTruthy();
  const blocked=await separate.request.post(base+"/api/v1/auth/login",{headers,data:{email:"doctor@demo.invalid",password}});expect(blocked.status()).toBe(401);
  await panel.getByRole("button",{name:"Refresh security alerts"}).click();await expect(panel.getByText("Temporarily locked",{exact:true})).toBeVisible();
  const alertRow=panel.getByRole("article",{name:"Security alert "+alert.id,exact:true});
  await expect(alertRow.getByRole("heading",{name:"Repeated unsuccessful sign-ins"})).toBeVisible();
  await alertRow.getByRole("button",{name:"Mark alert read"}).click();await expect(alertRow.getByText("Read",{exact:true})).toBeVisible();
  const unlock=panel.getByRole("form",{name:"Clear temporary demo sign-in lock"});
  await expect(unlock.getByRole("button",{name:"Clear temporary lock"})).toBeDisabled();
  await unlock.getByLabel("Current account password",{exact:true}).fill(password!);
  await unlock.getByRole("checkbox").check();
  const result=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/demo-security/unlock"&&r.request().method()==="POST");
  await unlock.getByRole("button",{name:"Clear temporary lock"}).click();expect((await result).ok()).toBeTruthy();
  await expect(panel.getByText("Not locked",{exact:true})).toBeVisible();
  expect((await get()).failedCount).toBe(0);
  await page.reload();await expect(alertRow.getByText("Read",{exact:true})).toBeVisible();
  // Successful fresh session is verified without recording actual credentials into any artifact.
  const resumed=await separate.request.post(base+"/api/v1/auth/login",{headers,data:{email:"doctor@demo.invalid",password}});expect(resumed.ok()).toBeTruthy();
 }finally{
  const current=await page.request.get(base+"/api/v1/demo-security").catch(()=>null);
  if(current?.ok()&&(await current.json()).data.lockedUntil)await page.request.post(base+"/api/v1/demo-security/unlock",{headers,data:{password,confirm:true}});
  await separate.close().catch(()=>{});
 }
});
test("fictional vaccination owner plan date amendment, due exercise recording and future cancellation",async({page,browser})=>{
 await login(page,"patient");await page.goto(base+"/dashboard/profile");
 const panel=page.getByRole("region",{name:"Vaccination planning exercise"});
 await expect(panel).toBeVisible();
 const create=panel.getByRole("form",{name:"Create fictional vaccination plan"});
 async function add(label:string,plannedDate:string){
  await create.getByLabel("Training exercise label").selectOption(label);
  await create.getByLabel("Fictional planned date (IST)").fill(plannedDate);
  await expect(create.getByRole("button",{name:"Save fictional plan"})).toBeDisabled();
  await create.getByRole("checkbox").check();
  const response=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/demo-vaccination"&&r.request().method()==="POST");
  await create.getByRole("button",{name:"Save fictional plan"}).click();const result=await response;expect(result.ok()).toBeTruthy();return (await result.json()).data.id;
 }
 const id=await add("demo_primary",date());
 const due=panel.getByRole("article",{name:"Fictional vaccination plan "+id,exact:true});
 await due.getByRole("button",{name:"Record exercise",exact:true}).click();
 const confirm=due.getByRole("form",{name:"Confirm fictional plan status"});
 await confirm.getByRole("checkbox").check();await confirm.getByRole("button",{name:"Confirm exercise recorded"}).click();
 await expect(due.getByText("Recorded",{exact:true})).toBeVisible();
 const future=await add("demo_followup",date(3)),row=panel.getByRole("article",{name:"Fictional vaccination plan "+future,exact:true});
 await expect(row.getByRole("button",{name:"Record exercise",exact:true})).toBeDisabled();
 await row.getByRole("button",{name:"Edit fictional date"}).click();
 const edit=row.getByRole("form",{name:"Edit fictional planned date"});
 await edit.getByLabel("New fictional date (IST)").fill(date(4));await edit.getByRole("checkbox").check();
 await edit.getByRole("button",{name:"Save fictional date"}).click();await expect(row.getByText("Planned date: "+date(4)+" (IST)",{exact:true})).toBeVisible();
 await row.getByRole("button",{name:"Cancel fictional plan"}).click();
 const cancel=row.getByRole("form",{name:"Confirm fictional plan status"});await cancel.getByRole("checkbox").check();await cancel.getByRole("button",{name:"Confirm plan cancelled"}).click();await expect(row.getByText("Cancelled",{exact:true})).toBeVisible();
 await page.reload();await expect(row.getByText("Cancelled",{exact:true})).toBeVisible();await expect(due.getByText("Recorded",{exact:true})).toBeVisible();
 const doctorContext=await browser.newContext();try{const doctor=await doctorContext.newPage();await login(doctor,"doctor");expect((await doctor.request.get(base+"/api/v1/demo-vaccination")).status()).toBe(403);expect((await doctor.request.patch(base+"/api/v1/demo-vaccination/"+id,{headers,data:{plannedDate:date(2),confirmFictional:true}})).status()).toBe(403)}finally{await doctorContext.close().catch(()=>{})}
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
