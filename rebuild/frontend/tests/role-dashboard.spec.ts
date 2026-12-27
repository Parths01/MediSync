import {test,expect,type Page} from "@playwright/test";
const base=process.env.MEDISYNC_TEST_URL||"http://localhost:5173",password=process.env.DEMO_PASSWORD,headers={Origin:new URL(base).origin};
test.setTimeout(90_000);test.use({trace:"off",screenshot:"off",video:"off"});
async function login(page:Page,email:string){if(!password)throw Error("DEMO_PASSWORD required; synthetic fixtures only.");page.setDefaultTimeout(15_000);page.setDefaultNavigationTimeout(15_000);await page.goto(base+"/login");await page.getByLabel("Email address",{exact:true}).fill(email);await page.getByLabel("Password",{exact:true}).fill(password);const ready=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/auth/login"&&r.request().method()==="POST");await page.getByRole("button",{name:"Sign in",exact:true}).click();const login=await ready;expect(login.ok(),"Synthetic account login HTTP "+login.status()).toBeTruthy();await expect(page.getByRole("navigation",{name:"Workspace navigation"})).toBeVisible()}
const roleCases=[["patient","Patient workspace overview"],["doctor","Provider workspace overview"],["pharmacist","Pharmacy training overview"],["support_executive","Support workflow overview"],["super_admin","Synthetic platform administration overview"]] as const;
for(const [role,title] of roleCases){
 test("actual scoped role dashboard "+role,async({page})=>{
   await login(page,role+"@demo.invalid");await page.goto(base+"/dashboard");
   const panel=page.getByRole("region",{name:title,exact:true});await expect(panel).toBeVisible();
   const response=await page.request.get(base+"/api/v1/demo-role-dashboard");expect(response.ok()).toBeTruthy();const data=(await response.json()).data;
   expect(data.role).toBe(role);expect(data.metrics.length).toBeGreaterThan(0);
   for(const metric of data.metrics){const cell=panel.getByRole("article",{name:"Role metric "+metric.key,exact:true});await expect(cell.locator("dd")).toHaveText(metric.value===null?"Unavailable":String(metric.value));expect(["own","organization","synthetic_admin","consented_queue"]).toContain(metric.scope);if(role!=="super_admin")expect(metric.scope).not.toBe("synthetic_admin");}
   for(const activity of data.activity){expect(activity).not.toHaveProperty("resourceId");expect(activity).not.toHaveProperty("actorId");expect(activity).not.toHaveProperty("content")}
   if(role!=="patient")await expect(panel.locator('a[href="/dashboard/records"]')).toHaveCount(0);
   if(role!=="super_admin")await expect(panel.locator('a[href="/dashboard/audit"]')).toHaveCount(0);
   if(role==="patient"){
    const note=await page.request.post(base+"/api/v1/medical-records",{headers,data:{category:"patient_note",title:"Demo dashboard count "+Date.now(),content:"Fictional workflow fixture only."}});expect(note.ok()).toBeTruthy();
    const refreshed=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/demo-role-dashboard"&&r.request().method()==="GET");
    await panel.getByRole("button",{name:"Refresh role overview"}).click();const next=await refreshed;expect(next.ok()).toBeTruthy();const actual=(await next.json()).data;const noteMetric=actual.metrics.find((m:{href:string})=>m.href==="/dashboard/records");expect(noteMetric).toBeTruthy();const old=data.metrics.find((m:{key:string})=>m.key===noteMetric.key);expect(noteMetric.value).toBe(old.value+1);await expect(panel.getByRole("article",{name:"Role metric "+noteMetric.key,exact:true}).locator("dd")).toHaveText(String(noteMetric.value));
   }
   await page.setViewportSize({width:390,height:844});await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
 });
}
