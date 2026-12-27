import {test,expect,type Page} from "@playwright/test";
const base=process.env.MEDISYNC_TEST_URL||"http://localhost:5173",password=process.env.DEMO_PASSWORD,headers={Origin:new URL(base).origin},root="/api/v1/admin/demo-oversight";
test.setTimeout(120_000);test.use({trace:"off",screenshot:"off",video:"off"});
async function login(page:Page,email:string){if(!password)throw Error("DEMO_PASSWORD required; synthetic fixture only.");page.setDefaultTimeout(15_000);page.setDefaultNavigationTimeout(15_000);await page.goto(base+"/login");await page.getByLabel("Email address",{exact:true}).fill(email);await page.getByLabel("Password",{exact:true}).fill(password);const posted=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/auth/login"&&r.request().method()==="POST");await page.getByRole("button",{name:"Sign in",exact:true}).click();const response=await posted;expect(response.ok(),"Synthetic login HTTP "+response.status()).toBeTruthy();await expect(page.getByRole("navigation",{name:"Workspace navigation"})).toBeVisible()}
test("supervised fictional suspension revokes active session and reactivation preserves history; organization review not verification",async({page,browser})=>{
 await login(page,"super_admin@demo.invalid");await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("link",{name:"Audit summary",exact:true}).click();
 const other=await browser.newContext();let id:number|null=null;
 try{
  const patient=await other.newPage();await login(patient,"governance_patient@demo.invalid");const me=await patient.request.get(base+"/api/v1/auth/me");expect(me.ok()).toBeTruthy();id=(await me.json()).data.id;
  expect((await patient.request.get(base+root+"/accounts")).status()).toBe(403);
  const panel=page.getByRole("region",{name:"Fictional account and organization governance"});
  const filter=panel.getByRole("form",{name:"Filter synthetic accounts"});await filter.getByLabel("Account reference or role").fill(String(id));await filter.getByRole("button",{name:"Apply account filters"}).click();
  const item=panel.getByRole("article",{name:"Synthetic account governance "+id,exact:true});await expect(item).toContainText("Active");
  const initial=await page.request.get(base+root+"/accounts?q="+id);expect(initial.ok()).toBeTruthy();const a=(await initial.json()).data.items[0];expect(a.id).toBe(id);
  await item.getByRole("button",{name:"Suspend fictional account"}).click();const suspend=item.getByRole("form",{name:"Confirm fictional account suspension"});await expect(suspend.getByRole("button",{name:"Confirm fictional account suspension"})).toBeDisabled();await suspend.getByRole("checkbox").check();
  const changed=page.waitForResponse(r=>new URL(r.url()).pathname===root+"/accounts/"+id+"/status"&&r.request().method()==="PATCH");await suspend.getByRole("button",{name:"Confirm fictional account suspension"}).click();const r=await changed;expect(r.ok(),"Dedicated synthetic governance suspension HTTP "+r.status()).toBeTruthy();await expect(item).toContainText("Inactive");expect((await patient.request.get(base+"/api/v1/auth/me")).status()).toBe(401);
  const stale=await page.request.patch(base+root+"/accounts/"+id+"/status",{headers,data:{active:true,expectedRevision:a.revision,reason:"TRAINING_REVIEW",confirmedTraining:true}});expect(stale.status()).toBe(409);
  await item.getByRole("button",{name:"View account governance history"}).click();const history=item.getByRole("group",{name:"Account governance history"});await expect(history.getByText(/Revision \d+: Suspended/)).toBeVisible();
  await item.getByRole("button",{name:"Reactivate fictional account"}).click();const activate=item.getByRole("form",{name:"Confirm fictional account reactivation"});await activate.getByRole("checkbox").check();await activate.getByRole("button",{name:"Confirm fictional account reactivation"}).click();await expect(item).toContainText("Active");
  expect((await patient.request.get(base+"/api/v1/auth/me")).status()).toBe(401);
  await item.getByRole("button",{name:"View account governance history"}).click();await expect(history.getByText(/Revision \d+: Reactivated/)).toBeVisible();
  const orgResponse=await page.request.get(base+root+"/organizations?type=pharmacy");expect(orgResponse.ok()).toBeTruthy();const org=(await orgResponse.json()).data.items[0];expect(org).toBeTruthy();
  const organizations=panel.getByRole("form",{name:"Filter synthetic organizations"});await organizations.getByLabel("Organization reference or type").fill(String(org.id));await organizations.getByRole("button",{name:"Apply organization filters"}).click();
  const card=panel.getByRole("article",{name:"Synthetic organization governance "+org.id,exact:true});await card.getByRole("button",{name:"Review fictional organization metadata"}).click();
  const review=card.getByRole("form",{name:"Save fictional organization review"});await review.getByLabel("Local review status").selectOption("NEEDS_CHANGES");await review.getByRole("checkbox").check();await review.getByRole("button",{name:"Save fictional organization review"}).click();await expect(card).toContainText("Needs changes");
  const refreshed=await page.request.get(base+root+"/organizations?q="+org.id);expect(refreshed.ok()).toBeTruthy();const current=(await refreshed.json()).data.items[0];expect(current.verified).toBe(org.verified);expect(current.reviewStatus).toBe("NEEDS_CHANGES");
 }finally{
  if(id){const response=await page.request.get(base+root+"/accounts?q="+id).catch(()=>null);if(response?.ok()){const current=(await response.json()).data.items[0];if(current&&!current.active)await page.request.patch(base+root+"/accounts/"+id+"/status",{headers,data:{active:true,expectedRevision:current.revision,reason:"TRAINING_REVIEW",confirmedTraining:true}}).catch(()=>{})}}
  await other.close().catch(()=>{});
 }
});
