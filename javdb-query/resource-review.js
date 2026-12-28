/* 资源待审核 Loon 脚本 v1.1 - JavDB下载链接数据源缺证明保持禁用 */
"use strict";
/* 自动导入 + 待审核 v1.0
   数据源条件: 用户有权使用且允许采集。导入的新链接一律 pending, 不展示;
   用户逐条核实授权并填写 rightsNote 后 approve, 才进入可展示列表。 */
function normalizeCode(c){return String(c||"").toUpperCase().replace(/[\s_]+/g,"-").replace(/-+/g,"-");}
function createReviewQueue(store){
  const backend=store||null; let memory={pending:[],approved:[]};
  function load(){ if(backend){try{return JSON.parse(backend.getItem("auto_import_review_v1"))||memory;}catch(e){return memory;}} return memory; }
  function save(state){ memory=state; if(backend) backend.setItem("auto_import_review_v1",JSON.stringify(state)); }
  return {
    state:load,
    enqueue(items){
      const s=load(); const seen=new Set([...s.pending,...s.approved].map(x=>x.link));
      let added=0;
      for(const item of items||[]){
        if(!item||!item.link||seen.has(item.link)) continue;
        s.pending.push(Object.assign({},item,{
          id:item.id||item.link, workCode:normalizeCode(item.workCode),
          authorization:"pending", rightsNote:"", status:"pending", importedAt:Date.now()
        })); seen.add(item.link); added++;
      }
      save(s); return added;
    },
    approve(id,rightsNote,evidenceRef){
      if(typeof rightsNote!=="string"||!rightsNote.trim()) throw new Error("必须填写 rightsNote 权利说明");
      if(typeof evidenceRef!=="string"||!evidenceRef.trim()) throw new Error("必须填写 evidenceRef 授权证明出处");
      const s=load(); const i=s.pending.findIndex(x=>x.id===id);
      if(i<0) throw new Error("待审核列表中无此项: "+id);
      const item=s.pending.splice(i,1)[0];
      item.authorization="authorized"; item.rightsNote=rightsNote.trim();
      item.status="approved"; item.approvedAt=Date.now();
      item.evidenceRef=evidenceRef.trim();
      item.reviewRecord="字段填写完整仅为人工审核记录, 不自动证明分发授权";
      s.approved.push(item); save(s); return item;
    },
    reject(id){ const s=load(); const before=s.pending.length;
      s.pending=s.pending.filter(x=>x.id!==id); save(s); return before-s.pending.length; },
    listPending(){ return load().pending.slice(); },
    listApproved(workCode){ const code=normalizeCode(workCode);
      return load().approved.filter(x=>x.authorization==="authorized"&&x.status==="approved"&&(!code||x.workCode===code)&&typeof x.rightsNote==="string"&&x.rightsNote.trim()&&typeof x.evidenceRef==="string"&&x.evidenceRef.trim()); }
  };
}
async function autoImport(config,queue,fetcher,query){
  if(!config||!config.name||!config.urlTemplate) throw new Error("配置须含 name 与 urlTemplate");
  if(config.allowedToCollect!==true) throw new Error("数据源须确认允许采集 allowedToCollect=true");
  if(config.userHasRights!==true) throw new Error("数据源须确认用户有权使用 userHasRights=true");
  const doFetch=fetcher||(typeof fetch!=="undefined"?fetch:null);
  if(!doFetch) throw new Error("当前环境无 fetch, 请注入 fetcher");
  const url=config.urlTemplate.replace("{query}",encodeURIComponent(query||""));
  const resp=await doFetch(url);
  const text=typeof resp==="string"?resp:await resp.text();
  let items;
  try{ const data=JSON.parse(text);
    items=data.resources||data.items||(Array.isArray(data)?data:[]);
    if(data.works) items=items.concat(data.works.flatMap(w=>(w.resources||[]).map(r=>Object.assign({workCode:w.code,title:r.title||w.title},r))));
  }catch(e){
    items=text.split(/\s+/).filter(x=>/^(https?|magnet:|ed2k:)/i.test(x)).map(link=>({link,workCode:query}));
  }
  items=items.map(x=>Object.assign({},x,{source:config.name}));
  return {fetched:items.length,added:queue.enqueue(items)};
}

/* ---- v1.1 候选数据源与双重证明 ----
   条件一 站点允许采集: 须提供可核验材料, 布尔值不算证明。
   条件二 单条链接分发授权: 逐条核验, approve 时须填 rightsNote 与 evidenceRef。
   两项独立, 缺任一保持禁用/隐藏。 */
function validateEvidence(ev,label){
  const missing=[];
  if(!ev||typeof ev!=="object") return [label+"证明缺失"];
  if(!ev.type) missing.push(label+"证明类型");
  if(!ev.reference) missing.push(label+"证明出处/文件编号");
  if(!ev.scope) missing.push(label+"证明适用范围");
  if(!ev.verifiedBy) missing.push(label+"核验人");
  if(!ev.verifiedAt) missing.push(label+"核验日期");
  return missing;
}
function evaluateCandidateSource(config){
  const missing=[];
  if(!config||!config.name) missing.push("数据源名称");
  if(!config||!config.urlTemplate) missing.push("采集地址模板");
  missing.push(...validateEvidence(config&&config.collectionPermission,"站点允许采集"));
  const scope=config&&config.collectionPermission&&config.collectionPermission.scope||"";
  if(scope&&!/采集|抓取|collect/i.test(scope)) missing.push("站点允许采集证明范围须明确包含采集");
  return {name:config&&config.name||"",status:missing.length?"disabled":"candidate",
    enabled:missing.length===0,missing,
    note:missing.length?"证明不完整, 保持禁用":"可设为候选数据源; 链接仍默认隐藏, 逐条核验批准后展示"};
}
async function autoImportCandidate(config,queue,fetcher,query){
  const verdict=evaluateCandidateSource(config);
  if(!verdict.enabled) throw new Error("候选数据源未启用, 缺少: "+verdict.missing.join("、"));
  const cfg=Object.assign({},config,{allowedToCollect:true,userHasRights:true});
  return autoImport(cfg,queue,fetcher,query);
}
function approveWithEvidence(queue,id,rightsNote,evidenceRef){
  if(!evidenceRef||!String(evidenceRef).trim()) throw new Error("逐条批准须填写分发授权证明出处 evidenceRef");
  const item=queue.approve(id,rightsNote,evidenceRef);
  return item;
}

/* ---- Loon 持久化适配与页面 ---- */
const loonStore={
  getItem(k){ try{return $persistentStore.read(k);}catch(e){return null;} },
  setItem(k,v){ try{return $persistentStore.write(v,k);}catch(e){return false;} }
};
const reviewQueue=createReviewQueue(loonStore);
/* 数据源配置: 填齐证明材料前保持禁用。JavDB 缺证明, 不要在此启用。 */
const SOURCE_CONFIG={
  name:"my-authorized-source",
  urlTemplate:"https://example.com/api/search?q={query}",
  collectionPermission:null
};
function esc(s){return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
function page(title,body){return {response:{status:200,headers:{"Content-Type":"text/html; charset=utf-8"},
  body:"<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'><title>"+esc(title)+"</title>"+
  "<style>body{font-family:-apple-system;background:#3F3F41;color:#fff;padding:16px}a{color:#7dd3fc}.card{background:#555;border-radius:12px;padding:12px;margin:10px 0}input{width:100%;margin:6px 0;padding:8px;border-radius:8px;border:0}button{padding:8px 14px;border-radius:8px;border:0}</style>"+body}};}
function renderPending(){
  const items=reviewQueue.listPending();
  const verdict=evaluateCandidateSource(SOURCE_CONFIG);
  let h="<h1>待审核("+items.length+")</h1><p>数据源状态: "+esc(verdict.status)+
    (verdict.missing.length?" 缺少: "+esc(verdict.missing.join("、")):"")+"</p>";
  if(!items.length) h+="<p>暂无待审核链接</p>";
  for(const it of items){
    h+="<div class=card><div>"+esc(it.workCode)+" "+esc(it.title||"")+"</div>"+
      "<div>"+esc(it.protocol||"")+" · 来源 "+esc(it.source||"")+" · 默认隐藏</div>"+
      "<form method=get action=/approve><input type=hidden name=id value='"+esc(it.id)+"'>"+
      "<input name=rightsNote placeholder='rightsNote 权利说明(必填)'>"+
      "<input name=evidenceRef placeholder='evidenceRef 授权证明出处(必填)'>"+
      "<button>核验批准</button></form>"+
      "<form method=get action=/reject><input type=hidden name=id value='"+esc(it.id)+"'><button>拒绝</button></form></div>";
  }
  return page("待审核",h);
}
function renderApproved(code){
  const items=reviewQueue.listApproved(code||"");
  let h="<h1>已批准链接</h1>";
  if(!items.length) h+="<p>暂无已批准链接</p>";
  for(const it of items){
    h+="<div class=card><div>"+esc(it.workCode)+" "+esc(it.title||"")+"</div>"+
      "<div>"+esc(it.rightsNote)+" · "+esc(it.evidenceRef||"")+"</div>"+
      "<a href='"+esc(it.link)+"'>下载</a></div>";
  }
  return page("已批准",h);
}
function parseQuery(url){
  const q={}; const s=(url.split("?")[1]||"");
  for(const pair of s.split("&")){ if(!pair) continue;
    const i=pair.indexOf("="); q[decodeURIComponent(pair.slice(0,i))]=decodeURIComponent((pair.slice(i+1)||"").replace(/\+/g," ")); }
  return q;
}
if(typeof $request!=="undefined"){
  const url=$request.url; const q=parseQuery(url);
  try{
    if(url.includes("/approve")){ approveWithEvidence(reviewQueue,q.id,q.rightsNote,q.evidenceRef); $done(renderPending()); }
    else if(url.includes("/reject")){ reviewQueue.reject(q.id); $done(renderPending()); }
    else if(url.includes("/approved")){ $done(renderApproved(q.code)); }
    else if(url.includes("/import")){
      const verdict=evaluateCandidateSource(SOURCE_CONFIG);
      if(!verdict.enabled){ $done(page("数据源禁用","<h1>数据源保持禁用</h1><p>缺少: "+esc(verdict.missing.join("、"))+"</p>")); }
      else{
        const fetcher=(u)=>new Promise((resolve,reject)=>{
          $httpClient.get({url:u,timeout:20000},(err,resp,data)=>err?reject(new Error(String(err))):resolve(data));
        });
        autoImportCandidate(SOURCE_CONFIG,reviewQueue,fetcher,q.code||"")
          .then(()=> $done(renderPending()))
          .catch(e=> $done(page("导入失败","<h1>导入失败</h1><p>"+esc(e.message)+"</p>")));
      }
    }
    else $done(renderPending());
  }catch(e){ $done(page("错误","<h1>错误</h1><p>"+esc(e.message)+"</p>")); }
}
