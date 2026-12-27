import {test,expect,type Page} from "@playwright/test";
import {readFile} from "node:fs/promises";
const base=process.env.MEDISYNC_TEST_URL||"http://localhost:5173";
const password=process.env.DEMO_PASSWORD;
test.setTimeout(120_000);
test.use({trace:"off",screenshot:"off",video:"off",acceptDownloads:true});
async function login(page:Page,role:"patient"|"doctor"){
 if(!password)throw Error("DEMO_PASSWORD required; synthetic fixture only.");
 page.setDefaultTimeout(15_000);page.setDefaultNavigationTimeout(15_000);
 await page.goto(base+"/login");await page.getByLabel("Email address",{exact:true}).fill(role+"@demo.invalid");
 await page.getByLabel("Password",{exact:true}).fill(password);await page.getByRole("button",{name:"Sign in",exact:true}).click();
 await expect(page.getByText("Demo workspace. Do not enter real patient information.")).toBeVisible();
}
test("fictional owner note category filters and immutable history survive optimistic amendment",async({page})=>{
 await login(page,"patient");await page.goto(base+"/dashboard/records");
 await page.getByText("Open versioned fictional note workspace",{exact:true}).click();
 const timeline=page.getByRole("region",{name:"Personal note timeline and versions"});
 const create=timeline.getByRole("form",{name:"Create fictional note"});
 const title="Demo timeline "+Date.now(),content="Fictional document checklist exercise.";
 await create.getByLabel("Fictional note title").fill(title);
 await create.getByLabel("Fictional note category").selectOption("document_checklist");
 await create.getByLabel("Fictional note content").fill(content);
 await expect(create.getByRole("button",{name:"Create fictional note"})).toBeDisabled();
 await create.getByRole("checkbox").check();
 const saved=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/demo-record-tools"&&r.request().method()==="POST");
 await create.getByRole("button",{name:"Create fictional note"}).click();
 const response=await saved;expect(response.ok()).toBeTruthy();const item=(await response.json()).data;
 const filters=timeline.getByRole("form",{name:"Filter fictional note timeline"});
 await filters.getByLabel("Note category filter").selectOption("document_checklist");
 await filters.getByLabel("Search note title or content").fill(title);
 await filters.getByRole("button",{name:"Apply note filters"}).click();
 const row=timeline.getByRole("article",{name:"Fictional note "+item.id,exact:true});
 await expect(row.getByRole("heading",{name:title,exact:true})).toBeVisible();
 await row.getByRole("button",{name:"Amend note"}).click();
 const amend=row.getByRole("form",{name:"Amend fictional note"});
 const updated="Fictional document checklist revised.";
 await amend.getByLabel("Fictional note content").fill(updated);
 await amend.getByRole("checkbox").check();
 const amended=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/demo-record-tools/"+item.id&&r.request().method()==="PATCH");
 await amend.getByRole("button",{name:"Save note amendment"}).click();expect((await amended).ok()).toBeTruthy();
 await expect(row.getByText(updated,{exact:true})).toBeVisible();
 const stale=await page.request.patch(base+"/api/v1/demo-record-tools/"+item.id,{data:{expectedRevision:1,title,content:"Stale fictional text.",category:"document_checklist",confirmedDemo:true}});
 expect(stale.status()).toBe(409);
 await row.getByRole("button",{name:"View note history"}).click();
 const history=row.getByRole("group",{name:"Fictional note history"});
 await expect(history.getByRole("heading",{name:"Revision 1",exact:true})).toBeVisible();
 await expect(history.getByRole("heading",{name:"Revision 2",exact:true})).toBeVisible();
 await expect(history.getByText(content,{exact:true})).toBeVisible();
 await page.reload();await page.getByText("Open versioned fictional note workspace",{exact:true}).click();await filters.getByLabel("Search note title or content").fill(title);await filters.getByRole("button",{name:"Apply note filters"}).click();
 await expect(row.getByText(updated,{exact:true})).toBeVisible();
});
test("educational doctor amendment preserves scoped revisions and patient final-only PDF access",async({page:doctor,browser})=>{
 await login(doctor,"doctor");
 const date=(offset:number)=>new Date(Date.now()+19800000+offset*86400000).toISOString().slice(0,10);
 const from=date(26),to=date(32),r=await doctor.request.get(base+`/api/v1/provider-calendar?from=${from}&to=${to}`);
 expect(r.ok()).toBeTruthy();const existing=(await r.json()).data;
 let window:{startsAt:string;endsAt:string}|null=null;
 for(let offset=26;offset<=32&&!window;offset++)for(let h=8;h<18&&!window;h++){
  const d=date(offset);if(existing.leaveDates.includes(d))continue;
  const begin=Date.parse(d+"T"+String(h).padStart(2,"0")+":15:00+05:30"),end=begin+20*60000;
  if(!existing.slots.some((s:{enabled:boolean;startsAt:string;endsAt:string})=>s.enabled&&Date.parse(s.startsAt)<end&&Date.parse(s.endsAt)>begin))window={startsAt:new Date(begin).toISOString(),endsAt:new Date(end).toISOString()};
 }
 if(!window)throw Error("No free synthetic slot fixture.");
 const created=await doctor.request.post(base+"/api/v1/availability",{data:window});expect(created.ok()).toBeTruthy();
 const slotId=String((await created.json()).data.id),context=await browser.newContext();
 try{
  const patient=await context.newPage();await login(patient,"patient");
  const booked=await patient.request.post(base+"/api/v1/appointments",{data:{slotId,consultationType:"in_person",reason:"Fictional revision test "+Date.now()}});expect(booked.ok()).toBeTruthy();
  const id=String((await booked.json()).data.id);
  for(const status of ["CONFIRMED","CHECKED_IN","IN_PROGRESS"]){
   const changed=await doctor.request.patch(base+"/api/v1/appointments/"+id+"/status",{data:{status}});expect(changed.ok()).toBeTruthy();
  }
  const path="/consultation-notes/"+id,label="Demo educational revision "+Date.now(),old="Fictional educational workflow draft only.";
  const original=await doctor.request.post(base+"/api/v1"+path,{data:{title:label,summary:old}});expect(original.ok()).toBeTruthy();const draftId=(await original.json()).data.id;
  const historyPath=`/demo-draft-history/consultation/${id}/${draftId}`;
  const privateRead=await patient.request.get(base+"/api/v1"+historyPath);expect(privateRead.ok()).toBeFalsy();
  await doctor.goto(base+"/dashboard/appointments/"+id+"/workspace");
  const history=doctor.getByRole("group",{name:"Educational draft history "+draftId,exact:true});
  await history.getByRole("button",{name:"View draft history"}).click();
  await expect(history.getByText("Current revision: 1 · Draft")).toBeVisible();
  await history.getByRole("button",{name:"Amend educational draft"}).click();
  const form=history.getByRole("form",{name:"Amend educational draft"});
  const revised="Fictional educational workflow revised; no clinical data.";
  await form.getByLabel("Amended synthetic text").fill(revised);
  const response=doctor.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1"+historyPath&&r.request().method()==="PATCH");
  await form.getByRole("button",{name:"Save educational amendment"}).click();expect((await response).ok()).toBeTruthy();
  const stale=await doctor.request.patch(base+"/api/v1"+historyPath,{data:{expectedRevision:1,label,text:"Fictional workflow stale amendment."}});expect(stale.status()).toBe(409);
  const doctorVersions=await doctor.request.get(base+"/api/v1"+historyPath);expect(doctorVersions.ok()).toBeTruthy();expect((await doctorVersions.json()).data.versions.length).toBe(2);
  const shareRow=doctor.locator(".record-row").filter({has:doctor.getByRole("group",{name:"Educational draft history "+draftId,exact:true})});
  const shareResponse=doctor.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1"+path+"/"+draftId+"/share"&&r.request().method()==="PATCH");
  await shareRow.getByRole("button",{name:"Share demo draft",exact:true}).click();expect((await shareResponse).ok()).toBeTruthy();
  await patient.goto(base+"/dashboard/appointments/"+id+"/workspace");
  const recipient=patient.getByRole("group",{name:"Educational draft history "+draftId,exact:true});
  await recipient.getByRole("button",{name:"View draft history"}).click();
  await expect(recipient.getByText("Current revision: 2 · Shared")).toBeVisible();
  await expect(recipient.getByText(revised,{exact:true})).toBeVisible();
  await expect(recipient.getByText(old,{exact:true})).toHaveCount(0);
  await expect(recipient.getByRole("button",{name:"Amend educational draft"})).toHaveCount(0);
  const wait=patient.waitForEvent("download");await recipient.getByRole("button",{name:"Download educational statement PDF"}).click();const pdf=await wait;
  expect(pdf.suggestedFilename()).toBe("medisync-educational-draft-metadata.pdf");expect((await readFile((await pdf.path())!)).subarray(0,5).toString()).toBe("%PDF-");
 }finally{await context.close().catch(()=>{})}
});
