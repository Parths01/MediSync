import {test,expect,type Page} from "@playwright/test";
const base=process.env.MEDISYNC_TEST_URL||"http://localhost:5173",password=process.env.DEMO_PASSWORD,headers={Origin:new URL(base).origin},root="/api/v1/demo-hospital-journey";
test.setTimeout(130_000);test.use({trace:"off",screenshot:"off",video:"off"});
async function login(page:Page,email:string){if(!password)throw Error("DEMO_PASSWORD required; synthetic fixture only.");page.setDefaultTimeout(15_000);page.setDefaultNavigationTimeout(15_000);await page.goto(base+"/login");await page.getByLabel("Email address",{exact:true}).fill(email);await page.getByLabel("Password",{exact:true}).fill(password);const posted=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/auth/login"&&r.request().method()==="POST");await page.getByRole("button",{name:"Sign in",exact:true}).click();const response=await posted;expect(response.ok(),"Synthetic login HTTP "+response.status()).toBeTruthy();await expect(page.getByRole("navigation",{name:"Workspace navigation"})).toBeVisible()}
const panelName="Hospital walk-in, OPD and admission training";
test("synthetic owner-confirmed hospital admission/discharge and OPD terminal transitions are role scoped",async({page,browser})=>{
 await login(page,"patient@demo.invalid");const context=await browser.newContext(),staff=await context.newPage();let current:number|null=null;
 try{
  await login(staff,"hospital_admin@demo.invalid");const workspace=await staff.request.get(base+"/api/v1/workspace");expect(workspace.ok()).toBeTruthy();const hospital=(await workspace.json()).data.organizations.find((o:{name:string;type:string})=>o.name==="Demo City Hospital"&&o.type==="hospital");expect(hospital).toBeTruthy();
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("link",{name:"Hospital intake",exact:true}).click();await staff.getByRole("navigation",{name:"Workspace navigation"}).getByRole("link",{name:"Hospital intake",exact:true}).click();
  const ownerPanel=page.getByRole("region",{name:panelName}),staffPanel=staff.getByRole("region",{name:panelName});
  await expect(staffPanel.getByRole("form",{name:"Request fictional hospital walk-in"})).toHaveCount(0);
  async function create(){
   const form=ownerPanel.getByRole("form",{name:"Request fictional hospital walk-in"});await form.getByLabel("Journey training hospital").selectOption(String(hospital.id));await expect(form.getByRole("button",{name:"Request fictional hospital journey"})).toBeDisabled();await form.getByRole("checkbox").check();const response=page.waitForResponse(r=>new URL(r.url()).pathname===root&&r.request().method()==="POST");await form.getByRole("button",{name:"Request fictional hospital journey"}).click();const made=await response;expect(made.ok()).toBeTruthy();const data=(await made.json()).data;current=data.id;expect(data.status).toBe("REQUESTED");return data.id as number;
  }
  async function transition(actor:Page,id:number,action:string,next:string){
   const panel=actor.getByRole("region",{name:panelName});await panel.getByRole("button",{name:"Refresh fictional hospital journeys"}).click();
   const row=panel.getByRole("article",{name:"Fictional hospital journey "+id,exact:true});await row.getByRole("button",{name:action,exact:true}).click();
   const confirm=row.getByRole("form",{name:"Confirm fictional hospital journey transition"});await expect(confirm.getByRole("button",{name:"Confirm fictional transition"})).toBeDisabled();await confirm.getByRole("checkbox").check();
   const response=actor.waitForResponse(r=>new URL(r.url()).pathname===root+"/"+id&&r.request().method()==="PATCH");await confirm.getByRole("button",{name:"Confirm fictional transition"}).click();const r=await response;expect(r.ok()).toBeTruthy();await expect(row.getByText(next,{exact:true})).toBeVisible();
  }
  const id=await create();const denied=await page.request.patch(base+root+"/"+id,{headers,data:{action:"ACCEPT",expectedRevision:1,confirmedTraining:true}});expect(denied.status()).toBe(409);
  await transition(staff,id,"Accept fictional request","Accepted");
  await transition(staff,id,"Mark fictional check-in","Checked in");
  await transition(staff,id,"Propose fictional admission","Admission exercise proposed");
  await transition(page,id,"Confirm fictional admission","Admission exercise confirmed");
  await transition(staff,id,"Record fictional admission","Admitted (fictional)");
  await transition(staff,id,"Record fictional discharge","Discharged (fictional)");
  await ownerPanel.getByRole("button",{name:"Refresh fictional hospital journeys"}).click();const ownRow=ownerPanel.getByRole("article",{name:"Fictional hospital journey "+id,exact:true});await expect(ownRow.getByText("Discharged (fictional)",{exact:true})).toBeVisible();await ownRow.getByRole("button",{name:"View journey history"}).click();
  const hist=ownRow.getByRole("group",{name:"Fictional hospital journey history"});await expect(hist.getByText(/Revision 7: Discharged \(fictional\)/)).toBeVisible();current=null;
  const opd=await create();await transition(staff,opd,"Accept fictional request","Accepted");await transition(staff,opd,"Mark fictional check-in","Checked in");await transition(staff,opd,"Complete OPD exercise","OPD exercise completed");
  await page.reload();const terminal=ownerPanel.getByRole("article",{name:"Fictional hospital journey "+opd,exact:true});await expect(terminal.getByText("OPD exercise completed",{exact:true})).toBeVisible();current=null;
 }finally{
  if(current){const status=await page.request.get(base+root+"?state=all").catch(()=>null);if(status?.ok()){const item=(await status.json()).data.items.find((x:{id:number})=>x.id===current);if(item&&["REQUESTED","ACCEPTED","CHECKED_IN","ADMISSION_PROPOSED","ADMISSION_CONFIRMED"].includes(item.status))await page.request.patch(base+root+"/"+current,{headers,data:{action:"CANCEL",expectedRevision:item.revision,confirmedTraining:true}}).catch(()=>{});else if(item?.status==="ADMITTED")await staff.request.patch(base+root+"/"+current,{headers,data:{action:"DISCHARGE",expectedRevision:item.revision,confirmedTraining:true}}).catch(()=>{})}}
  await context.close().catch(()=>{});
 }
});
