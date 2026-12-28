/* Run from repository root: node tests/smoke.cjs. No production requests. */
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const source=fs.readFileSync("index.html","utf8");
const curriculum=JSON.parse(fs.readFileSync("v2-default.json","utf8"));
const portfolio=JSON.parse(fs.readFileSync("projects/portfolio-briefs.json","utf8"));
const items=curriculum.flatMap(x=>x.items);
assert.equal(curriculum.length,12);
assert.equal(new Set(items.map(x=>x.id)).size,items.length);
assert.equal(portfolio.projects.length,5);
assert.equal(portfolio.rubric.criteria.reduce((sum,c)=>sum+c.points,0),100);assert.equal(portfolio.rubric.passing,75);
assert.equal(items.length,139);
for(const p of portfolio.projects)assert.ok(items.some(x=>x.id===p.assignment_id&&x.kind==="homework"),p.name);
for(const m of curriculum)for(const [i,it] of m.items.entries()){assert.equal(it.module_id,m.id);assert.equal(it.pos,i);assert.ok(it.body&&it.title)}
const elements=new Map();
const el=id=>{if(!elements.has(id))elements.set(id,{innerHTML:"",textContent:"",isConnected:true,addEventListener(){},remove(){},querySelectorAll(){return[]},classList:{toggle(){},add(){},remove(){}}});return elements.get(id)};
const env={console,URL,Date,JSON,Math,Promise,setTimeout:()=>0,clearTimeout(){},matchMedia:()=>({matches:true}),requestAnimationFrame(){},location:{hash:"#school"},localStorage:{getItem:k=>k==="wt-map"?"list":null,setItem(){}},document:{getElementById:el,addEventListener(){},querySelectorAll:()=>[],createElement:()=>el("new"),body:{appendChild(){}}},fetch:async path=>({ok:true,json:async()=>path.includes("portfolio")?portfolio:curriculum}),supabase:{createClient:()=>({auth:{onAuthStateChange(){}}})},DOMPurify:{sanitize:(s,{ALLOWED_TAGS})=>{assert.ok(ALLOWED_TAGS.includes("h3"));assert.ok(ALLOWED_TAGS.includes("section"));return s}}};
env.window=env;env.scrollTo=()=>{};env.addEventListener=()=>{};env.setInterval=()=>0;
const ctx=vm.createContext(env);
const app=source.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
assert.ok(app.endsWith("\n}\n")||app.includes("start();\n}"));
const injected=app.replace(/start\(\);\s*}\s*$/, `
globalThis.test={
 init(mods,items){me={id:"test",email:"test@example.invalid"};profile={id:"test",name:"Тест",goal:100000,created_at:"2025-01-01",is_admin:false};Object.assign(V2,{mods,items,done:{},subs:[],hwc:[],loaded:true});},
 V2,nextAction,isDone,isPassed,curriculumPlan,moduleProgress,itemState,lessonVideo,videosHtml,studyPath,setStudyPath,fastDays,fastItems,dayComplete,
 rankingHtml,route(r){route=r}, go, drawSchool,drawProjects,drawItem,drawMe,drawTabs,studentProgress, setAdmin(){profile.is_admin=true}, setAll(a){all=a},
 setItem(id){location.hash="#s-"+id;route="item"}, setTab(t){v2tab=t},getTab(){return v2tab}
};}
`);
vm.runInContext(injected,ctx);
const t=ctx.test,M=curriculum.map(({items,...m})=>m);
(async()=>{
 t.init(M,items);
 const sample=[{alias:"A",xp:100,week_xp:50,tasks:1,week_tasks:1},{alias:"B",xp:200,week_xp:50,tasks:2,week_tasks:1},{alias:"<C>",xp:300,week_xp:30,tasks:2,week_tasks:0,mine:true}];
 const w=t.rankingHtml(sample,true),a=t.rankingHtml(sample,false);
 assert.match(w,/Твоё место · 3/);assert.match(w,/осталось 20 XP/);assert.match(w,/&lt;C&gt;/);
 assert.equal((w.match(/<td>1<\/td><td>[AB]/g)||[]).length,2);
 assert.match(a,/Твоё место · 1/);assert.match(t.rankingHtml([],true),/нет участников/);
 assert.match(t.rankingHtml([{...sample[2],week_xp:0}],true),/Пока без места/);

 t.drawTabs();assert.doesNotMatch(el("tabs").innerHTML,/Архив|#learn|7 дней/);
 t.setAdmin();t.drawTabs();assert.doesNotMatch(el("tabs").innerHTML,/#lessons|#learn/);assert.match(el("tabs").innerHTML,/#review/);
 t.init(M,items);
 const first=items.find(x=>x.kind==="lesson"),hw=items.find(x=>x.kind==="homework");
 t.V2.subs=[{id:"s-test",item_id:hw.id,status:"redo",created_at:"2025-01-01",files:[]}];
 assert.equal(t.nextAction(items).id,hw.id);
 assert.equal(t.isPassed(hw),false);
 await t.drawSchool(el("view"));assert.match(el("view").innerHTML,/Требуется доработка/);assert.match(el("view").innerHTML,/Полная программа/);assert.match(el("view").innerHTML,/Быстрый старт/);assert.match(el("view").innerHTML,/home-overview/);assert.doesNotMatch(el("view").innerHTML,/Архив · 7 дней/);assert.match(el("view").innerHTML,/139|114 уроков/);assert.equal((el("view").innerHTML.match(/wt-metrics/g)||[]).length,1);
 t.V2.subs[0].status="sent";assert.equal(t.isPassed(hw),true);assert.equal(t.isDone(hw),false);
 t.V2.subs[0].status="accepted";assert.equal(t.isDone(hw),true);
 t.setAll({prog:{test:{[first.id]:"2025-01-01"}},subs:[{user_id:"test",item_id:hw.id,status:"accepted"}]});
 const sp=t.studentProgress("test");assert.equal(sp.count,2);assert.equal(sp.total,139);assert.ok(sp.passed(hw));
 t.V2.done[first.id]="2025-01-01";assert.equal(t.isDone(first),true);
 const plan=t.curriculumPlan(curriculum,M,items);assert.equal(plan.items.length,items.length);assert.equal(plan.items[0].id,first.id);
 // Simulate older database: different IDs, same titles, uploaded recordings/files.
 const oldMods=M.map((m,i)=>({...m,id:"legacy-m-"+i})),old=items.map((it,i)=>({...it,id:"legacy-i-"+i,module_id:oldMods[M.findIndex(m=>m.id===it.module_id)].id,video:i===0?"https://youtu.be/fixture":"",files:i===0?[{name:"material.pdf",path:"fixture"}]:[]}));
 const mapped=t.curriculumPlan(curriculum,oldMods,old);assert.equal(mapped.items[0].id,"legacy-i-0");assert.equal(mapped.items[0].video,"https://youtu.be/fixture");assert.equal(mapped.items[0].files[0].name,"material.pdf");
 assert.throws(()=>t.curriculumPlan(curriculum,oldMods,[...old,{...old[0],id:"duplicate"}]),/Дубликат/);
 first.video="https://youtu.be/fixture";assert.equal(t.lessonVideo(first),null);assert.equal(t.videosHtml({videos:[["Запись","https://youtu.be/fixture"]]}),"");
 t.setItem(first.id);await t.drawItem(el("view"),"s-"+first.id);assert.ok(el("view").innerHTML.includes(first.title));assert.ok(!el("view").innerHTML.includes("novid"));assert.ok(!el("view").innerHTML.includes("<iframe"));assert.match(el("view").innerHTML,/Текстовый урок/);assert.match(el("v2pane").innerHTML,/<h3>/);assert.match(el("view").innerHTML,/Пройден ✓/);
 t.setTab("my");t.setItem(hw.id);await t.drawItem(el("view"),"s-"+hw.id);assert.equal(t.getTab(),"notes");assert.match(el("v2pane").innerHTML,/data-hw=/);assert.match(el("v2pane").innerHTML,/rubric/);
 // Both paths share the same progress and assignment IDs.
 assert.equal(t.studyPath(),"deep");
 t.setStudyPath("fast");
 assert.equal(t.studyPath(),"fast");
 const days=t.fastDays(),fast=t.fastItems(days);
 assert.equal(days.length,14);
 assert.equal(fast.length,61);
 assert.equal(new Set(fast.map(x=>x.id)).size,61);
 assert.ok(days.every(d=>d.entries.every(e=>e.item)));
 assert.ok(fast.some(x=>x.title.includes("Studio Form")));
 assert.ok(fast.some(x=>x.title.includes("DevTools")));
 assert.ok(fast.some(x=>x.title.includes("переговоры с вымышленным")));
 assert.ok(days[6].entries.some(e=>e.item.title.includes("Кофейня 2.0")));
 assert.ok(days[9].entries.some(e=>e.item.title.includes("Studio Form")));
 assert.ok(fast.some(x=>x.title==="Домашка: Лендинг кофейни"));
 assert.ok(!fast.some(x=>x.title.includes("WooCommerce")));
 assert.ok(t.isDone(first));
 t.route("school");await t.drawSchool(el("view"));
 assert.match(el("view").innerHTML,/href="#fast"/);
 assert.match(el("view").innerHTML,/href="#deep"/);
 assert.doesNotMatch(el("view").innerHTML,/План на 14 дней|Карта обучения/);
 // Follow the route link via the real hash router, independent of stored path.
 t.setStudyPath("deep");env.location.hash="#fast";await t.go();
 assert.equal(t.studyPath(),"fast");
 assert.match(el("view").innerHTML,/План на 14 дней/);
 assert.equal((el("view").innerHTML.match(/class="card wt-fast-day"/g)||[]).length,14);
 assert.ok(!el("view").innerHTML.includes("Карта обучения"));
 const boundary=days[0].entries.at(-1).item,after=days[1].entries[0].item;
 t.setStudyPath("deep");env.location.hash="#f-"+boundary.id;await t.go();
 assert.equal(t.studyPath(),"fast");
 assert.match(el("view").innerHTML,/План дня 1/);
 assert.ok(el("view").innerHTML.includes('href="#f-'+after.id+'">Далее'));
 assert.match(el("view").innerHTML,/href="#fast"/);
 env.location.hash="#f-"+items.find(x=>!fast.some(f=>f.id===x.id)).id;await t.go();
 assert.match(el("view").innerHTML,/не входит в быстрый старт/);
 // Older databases resolve by module/title; unposted lessons do not count as done.
 t.V2.mods=oldMods;t.V2.items=old;
 assert.equal(t.fastItems(t.fastDays()).length,61);
 t.V2.items=old.filter(x=>x.title!==first.title);
 assert.equal(t.fastItems(t.fastDays()).length,60);
 assert.equal(t.dayComplete(t.fastDays()[0]),false);
 t.V2.mods=M;t.V2.items=items;t.setStudyPath("deep");
 env.location.hash="#deep";await t.go();
 assert.equal(t.studyPath(),"deep");
 assert.match(el("view").innerHTML,/Карта обучения/);
 assert.doesNotMatch(el("view").innerHTML,/План на 14 дней/);
 env.location.hash="#d-"+first.id;await t.go();
 assert.match(el("view").innerHTML,/Программа модуля/);
 assert.match(el("view").innerHTML,/href="#deep"/);
 env.location.hash="#fast";await t.go();
 assert.match(el("view").innerHTML,/План на 14 дней/);
 assert.ok(t.isDone(first));
 t.route("projects");await t.drawProjects(el("view"));assert.equal((el("view").innerHTML.match(/class="card wt-project"/g)||[]).length,5);assert.match(el("view").innerHTML,/75\/100/);for(const p of portfolio.projects)assert.ok(el("view").innerHTML.includes("#s-"+p.assignment_id));
 t.route("me");await t.drawMe(el("view"));assert.match(el("view").innerHTML,/Тест/);assert.match(el("view").innerHTML,/Настройки/);
 console.log("PASS: curriculum IDs, 5 assignments, progress and review states, safe sync mapping, dashboard, lesson markup, project links, student profile.");
})().catch(err=>{console.error(err);process.exitCode=1});
