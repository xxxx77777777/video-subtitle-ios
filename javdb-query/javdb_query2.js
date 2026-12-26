/*
 * JavDB 查询 - Loon 版
 * 浏览器打开 https://javdb.query/番号   例 https://javdb.query/SNOS-334
 *            https://javdb.query/rank/daily|weekly|monthly
 *            https://javdb.query/actor/演员名
 * 脚本拦截请求，用手机自己的网络请求 javdb.com 解析后返回结果页。
 * 只查资料/排行/演员作品，不抓下载链接，不处理登录与评论。
 */
const BASE = "https://javdb.com";
const MIRRORS = ["https://javdb570.com", "https://javdb36.com", "https://javdb.com"];
const SYNC_API = "https://marvelous-jelly-01577a.netlify.app/api/favs"; // 部署同步后端后填 https://站点域名/api/favs
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

function esc(s) {
  return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function clean(s) {
  return String(s || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
}
function coverUrl(id) {
  return id ? "https://c0.jdbstatic.com/covers/" + id.slice(0, 2).toLowerCase() + "/" + id + ".jpg" : "";
}
let lastDebug = "";
function getOnce(url, policy, extraHeaders) {
  return new Promise((resolve) => {
    $httpClient.get({
      url: url,
      headers: Object.assign({ "User-Agent": UA, "Accept-Language": "zh-CN,zh;q=0.9,ja;q=0.8" }, extraHeaders || {}),
      timeout: 8000, policy: policy
    }, (err, resp, data) => {
      const body = data || "";
      lastDebug = url + " · " + policy + " · 状态 " + (resp ? resp.status : "?") + " · 长度 " + body.length +
        (err ? " · 错误 " + err : "") + " · 开头: " + clean(body.slice(0, 200));
      resolve(!err && body.length > 500 ? body : "");
    });
  });
}
async function get(path) {
  if (path.startsWith("http")) return getOnce(path, "DIRECT");
  const tries = MIRRORS.map(base => getOnce(base + path, "DIRECT")).concat([getOnce(BASE + path, "兜底切换")]);
  const results = await Promise.all(tries);
  return results.find(Boolean) || "";
}
function parseList(htmlText, limit) {
  const movies = [], seen = {};
  const re = /href="\/v\/([A-Za-z0-9]+)"/g;
  let m;
  while ((m = re.exec(htmlText)) !== null && movies.length < (limit || 20)) {
    const id = m[1];
    if (seen[id]) continue;
    seen[id] = 1;
    const block = htmlText.slice(Math.max(0, m.index - 200), m.index + 2500);
    const item = { id: id, code: "", title: "", date: "", duration: "", score: "",
                   cover: coverUrl(id), url: BASE + "/v/" + id, tags: [] };
    const t = block.match(/<strong[^>]*>([^<]+)<\/strong>\s*([^<]*)/);
    if (t) { item.code = clean(t[1]); item.title = clean(t[2]); }
    if (!item.title) { const tt = block.match(/title="([^"]+)"/); if (tt) item.title = clean(tt[1]); }
    const c = block.match(/<img[^>]+src="([^"]*covers\/[^"]+)"/);
    if (c) item.cover = c[1].replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
    const d = block.match(/(\d{4}-\d{2}-\d{2})/);
    if (d) item.date = d[1];
    const du = block.match(/(\d+)\s*(?:分鐘|分钟|分)/);
    if (du) item.duration = du[1] + "分钟";
    const s = block.replace(/\d{4}-\d{2}-\d{2}/g, "").match(/(\d\.\d{1,2})/);
    if (s && parseFloat(s[1]) > 0 && parseFloat(s[1]) <= 5) item.score = s[1];
    const tagM = block.match(/class="tags"[^>]*>([\s\S]*?)<\/div>/);
    if (tagM) { const tre = />([^<]{1,20})</g; let tm; while ((tm = tre.exec(tagM[1])) !== null) { const tg = clean(tm[1]); if (tg) item.tags.push(tg); } }
    movies.push(item);
  }
  return movies;
}

const SYNC_JS = `
var SYNC_API = "__SYNC_API__";
function normF(d){d=d&&typeof d==="object"?d:{};var o={works:[],actors:[],deleted:{works:{},actors:{}},updatedAt:+d.updatedAt||0};
o.works=(d.works||[]).filter(function(w){return w&&w.code;}).map(function(w){return{code:String(w.code),title:String(w.title||""),cover:String(w.cover||""),url:String(w.url||""),ts:+w.ts||0};});
o.actors=(d.actors||[]).map(function(a){return typeof a==="string"?{name:a,ts:0}:{name:String(a.name||""),ts:+a.ts||0};}).filter(function(a){return a.name;});
if(d.deleted){o.deleted.works=d.deleted.works||{};o.deleted.actors=d.deleted.actors||{};}return o;}
function loadF(){try{return normF(JSON.parse(localStorage.getItem("javdb_favs")||"{}"));}catch(e){return normF({});}}
function saveF(f){f.updatedAt=Date.now();localStorage.setItem("javdb_favs",JSON.stringify(f));}
function mergeF(a,b){a=normF(a);b=normF(b);var o=normF({});
[a,b].forEach(function(src){for(var k in src.deleted.works)o.deleted.works[k]=Math.max(o.deleted.works[k]||0,+src.deleted.works[k]||0);
for(var k2 in src.deleted.actors)o.deleted.actors[k2]=Math.max(o.deleted.actors[k2]||0,+src.deleted.actors[k2]||0);});
var works={};a.works.concat(b.works).forEach(function(w){if(!works[w.code]||w.ts>works[w.code].ts)works[w.code]=w;});
o.works=Object.keys(works).map(function(k){return works[k];}).filter(function(w){return w.ts>(o.deleted.works[w.code]||0);}).sort(function(x,y){return y.ts-x.ts;});
var actors={};a.actors.concat(b.actors).forEach(function(x){if(!actors[x.name]||x.ts>actors[x.name].ts)actors[x.name]=x;});
o.actors=Object.keys(actors).map(function(k){return actors[k];}).filter(function(x){return x.ts>(o.deleted.actors[x.name]||0);}).sort(function(x,y){return y.ts-x.ts;});
o.updatedAt=Math.max(a.updatedAt,b.updatedAt);return o;}
function syncCode(){return localStorage.getItem("javdb_sync_code")||"";}
function setStatus(t){var el=document.getElementById("syncStatus");if(el)el.textContent=t;}
function syncPush(){var code=syncCode();if(!SYNC_API){setStatus("云同步未部署");return Promise.resolve();}
if(!code){setStatus("未设置同步码，仅本地收藏");return Promise.resolve();}
setStatus("同步中…");
return fetch(SYNC_API,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code:code,data:loadF()})})
.then(function(r){if(!r.ok)throw new Error(r.status);return r.json();})
.then(function(remote){saveF(mergeF(loadF(),remote));setStatus("已同步 "+new Date().toLocaleTimeString());if(window.renderF)renderF();})
.catch(function(e){setStatus("同步失败："+e.message);});}
function syncPull(){var code=syncCode();if(!SYNC_API){setStatus("云同步未部署");return Promise.resolve();}
if(!code){setStatus("未设置同步码，仅本地收藏");return Promise.resolve();}
setStatus("同步中…");
return fetch(SYNC_API+"?code="+encodeURIComponent(code))
.then(function(r){if(!r.ok)throw new Error(r.status);return r.json();})
.then(function(remote){saveF(mergeF(loadF(),remote));if(window.renderF)renderF();return syncPush();})
.catch(function(e){setStatus("同步失败："+e.message);});}
function favActor(name,el){var f=loadF();var now=Date.now();
var ex=f.actors.filter(function(a){return a.name===name;})[0];
if(ex){f.actors=f.actors.filter(function(a){return a.name!==name;});f.deleted.actors[name]=now;el.textContent="☆收藏这个演员";}
else{delete f.deleted.actors[name];f.actors.unshift({name:name,ts:now});el.textContent="★已收藏演员（点取消）";}
saveF(f);syncPush();}
function favWork(el){var f=loadF();var now=Date.now();var code=el.dataset.code;
var ex=f.works.filter(function(w){return w.code===code;})[0];
if(ex){f.works=f.works.filter(function(w){return w.code!==code;});f.deleted.works[code]=now;el.textContent="☆收藏";}
else{delete f.deleted.works[code];f.works.unshift({code:code,title:el.dataset.title,cover:el.dataset.cover,url:el.dataset.url,ts:now});el.textContent="★已收藏（点取消）";}
saveF(f);syncPush();}
`;
function syncScript() { return "<script>" + SYNC_JS.replace("__SYNC_API__", SYNC_API) + "</" + "script>"; }

function render(title, movies, note) {
  const cards = movies.map((it, i) => `
    <div class="card" data-tags="${esc((it.tags||[]).join(","))}" onclick="location.href='/v/${esc(it.id)}'">
      <img src="${esc(it.cover)}" loading="lazy">
      <div class="info">
        <div class="t">${i + 1}. ${esc(it.code)} ${esc(it.title)}</div>
        <div class="meta">${esc([it.date, it.duration, it.score ? "评分 " + it.score : ""].filter(Boolean).join(" | "))}</div>
        ${it.actors && it.actors.length ? `<div class="meta">演员: ${esc(it.actors.join("、"))}</div>` : ""}
        <a href="/v/${esc(it.id)}">详情</a> · <a href="javascript:void(0)" onclick="event.stopPropagation();favWork(this)" data-code="${esc(it.code)}" data-title="${esc(it.title)}" data-cover="${esc(it.cover)}" data-url="${esc(it.url)}">☆收藏</a>
      </div>
    </div>`).join("");
  const body = `<!DOCTYPE html><html lang="zh"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>
*{box-sizing:border-box}body{font-family:-apple-system,BlinkMacSystemFont,sans-serif;margin:0 auto;max-width:760px;padding:18px 14px 36px;background:linear-gradient(180deg,#26262a,#1b1b1e);color:#f2f2f2;line-height:1.5}
h3{font-size:22px;margin:4px 0 16px;letter-spacing:.02em}h4{margin:18px 0 8px;color:#ddd}
label{display:block;color:#aaa;font-size:13px;margin:18px 0 7px}
.row{display:flex;gap:8px}input{flex:1;min-width:0;padding:13px 14px;border-radius:14px;border:1px solid #4a4a4d;background:#333336;color:#fff;font-size:16px;outline:none}
input:focus{border-color:#8e8e93}button{padding:13px 20px;border:0;border-radius:14px;background:#f2f2f2;color:#1c1c1e;font-size:16px;font-weight:600}
.rank{display:flex;gap:8px;flex-wrap:wrap}.rank a{flex:1;text-align:center;padding:13px 6px;border-radius:14px;background:#333336;color:#fff;text-decoration:none;font-weight:600;border:1px solid #454549}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.chip{padding:8px 14px;border-radius:8px;background:#3a3a3d;color:#eee;font-size:14px;font-weight:400}.chip.on{background:#f2f2f2;color:#1c1c1e;font-weight:650}.card{display:flex;box-shadow:0 8px 24px rgba(0,0,0,.35);gap:12px;margin:12px 0;background:#2e2e30;border:1px solid #414145;border-radius:18px;padding:14px;align-items:flex-start}
.card img{width:140px;height:auto;object-fit:contain;border-radius:10px;background:#1c1c1e;flex:none}
.info{min-width:0}.t{font-weight:650;line-height:1.45;word-break:break-word}.meta{color:#a7a7ad;font-size:13px;margin:5px 0}
a{color:#d6d6da;text-decoration:none;font-size:14px}.card a{display:inline-block;margin-top:4px;padding:5px 10px;border-radius:999px;background:#3a3a3d}
p{color:#c7c7cc}
</style></head>
<body><h3>${esc(title)}</h3>${syncScript()}${title.indexOf("演员 ")===0 ? `<p><a href="javascript:void(0)" onclick="favActor('${esc(title.replace(/^演员 | 作品$/g, ""))}',this)">☆收藏这个演员</a></p>` : ""}${note ? `<p style="color:#aaa">${esc(note)}</p>` : ""}${(function(){var c={};movies.forEach(function(m){(m.tags||[]).forEach(function(t){c[t]=(c[t]||0)+1;});});var ks=Object.keys(c).sort(function(a,b){return c[b]-c[a];});if(!ks.length)return "";return '<div class="chips"><button class="chip on" onclick="filterTag(this,\'\')">全部</button>'+ks.map(function(k){return '<button class="chip" onclick="filterTag(this,\''+esc(k)+'\')">'+esc(k)+'('+c[k]+')</button>';}).join("")+'</div><script>function filterTag(el,t){document.querySelectorAll(".chip").forEach(function(x){x.classList.remove("on");});el.classList.add("on");document.querySelectorAll(".card").forEach(function(card){card.style.display=(!t||(card.dataset.tags||"").split(",").indexOf(t)>=0)?"flex":"none";});}<\/script>';})()}
${cards || "<p>没解析到作品。调试信息：" + esc(lastDebug) + "</p>"}
<p><a href="/">主页</a> · <a href="/fav">我的收藏</a> <span id="syncStatus" style="color:#888;font-size:12px"></span></p>${syncScript()}
<script>document.querySelectorAll(".t").forEach(function(el){var m=el.textContent.match(/^([0-9]+\.\s*[A-Z0-9-]+)\s+(.*)$/);if(!m)return;fetch("https://translate.googleapis.com/translate_a/single?client=gtx&sl=ja&tl=zh-CN&dt=t&q="+encodeURIComponent(m[2])).then(function(r){return r.json();}).then(function(j){var t=j[0].map(function(x){return x[0];}).join("");if(t)el.textContent=m[1]+" "+t;}).catch(function(){});});<\/script></body></html>`;
  $done({ response: { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" }, body: body } });
}

(async () => {
  try {
    const url = $request.url || "";
    if (/javdb\d*\.com/.test(url)) {
      const ck = ($request.headers && ($request.headers.Cookie || $request.headers.cookie)) || "";
      if (ck && ck.length > 20 && typeof $persistentStore !== "undefined") $persistentStore.write(ck, "javdb_cookie"); const ua2 = $request.headers["User-Agent"] || $request.headers["user-agent"] || ""; if (ua2) $persistentStore.write(ua2, "javdb_ua");
      return $done({});
    }
    const path = decodeURIComponent(url.replace(/^https?:\/\/javdb\.query\/?/, "")).replace(/\/$/, "");
    if (!path) {
      const home = `<!DOCTYPE html><html lang="zh"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>JavDB 查询</title>
<style>
*{box-sizing:border-box}body{font-family:-apple-system,BlinkMacSystemFont,sans-serif;margin:0 auto;max-width:760px;padding:18px 14px 36px;background:linear-gradient(180deg,#26262a,#1b1b1e);color:#f2f2f2;line-height:1.5}
h3{font-size:22px;margin:4px 0 16px;letter-spacing:.02em}h4{margin:18px 0 8px;color:#ddd}
label{display:block;color:#aaa;font-size:13px;margin:18px 0 7px}
.row{display:flex;gap:8px}input{flex:1;min-width:0;padding:13px 14px;border-radius:14px;border:1px solid #4a4a4d;background:#333336;color:#fff;font-size:16px;outline:none}
input:focus{border-color:#8e8e93}button{padding:13px 20px;border:0;border-radius:14px;background:#f2f2f2;color:#1c1c1e;font-size:16px;font-weight:600}
.rank{display:flex;gap:8px;flex-wrap:wrap}.rank a{flex:1;text-align:center;padding:13px 6px;border-radius:14px;background:#333336;color:#fff;text-decoration:none;font-weight:600;border:1px solid #454549}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.chip{padding:8px 14px;border-radius:8px;background:#3a3a3d;color:#eee;font-size:14px;font-weight:400}.chip.on{background:#f2f2f2;color:#1c1c1e;font-weight:650}.card{display:flex;box-shadow:0 8px 24px rgba(0,0,0,.35);gap:12px;margin:12px 0;background:#2e2e30;border:1px solid #414145;border-radius:18px;padding:14px;align-items:flex-start}
.card img{width:140px;height:auto;object-fit:contain;border-radius:10px;background:#1c1c1e;flex:none}
.info{min-width:0}.t{font-weight:650;line-height:1.45;word-break:break-word}.meta{color:#a7a7ad;font-size:13px;margin:5px 0}
a{color:#d6d6da;text-decoration:none;font-size:14px}.card a{display:inline-block;margin-top:4px;padding:5px 10px;border-radius:999px;background:#3a3a3d}
p{color:#c7c7cc}
</style></head>
<body><h3>JavDB 查询</h3>
<label>番号查询</label><div class="row"><input id="code" placeholder="如 SNOS-334" autocapitalize="characters"><button onclick="go('code','/')">查询</button></div>
<label>演员作品</label><div class="row"><input id="actor" placeholder="如 瀬戸環奈"><button onclick="go('actor','/actor/')">查询</button></div>
<label>账号收藏演员新作</label><div class="rank"><a href="/updates">看最近更新</a></div><label>我的收藏</label><div class="rank"><a href="/fav">收藏的作品和演员</a></div>
<label>有码排行榜</label><div class="rank"><a href="/rank/daily">日榜</a><a href="/rank/weekly">周榜</a><a href="/rank/monthly">月榜</a></div>
<script>function go(id,prefix){var v=document.getElementById(id).value.trim();if(v)location.href=prefix+encodeURIComponent(v);}</script>
</body></html>`;
      return $done({ response: { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" }, body: home } });
    }
    if (path === "fav") {
      const fav = `<!DOCTYPE html><html lang="zh"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>我的收藏</title>
<style>
*{box-sizing:border-box}body{font-family:-apple-system,BlinkMacSystemFont,sans-serif;margin:0 auto;max-width:760px;padding:18px 14px 36px;background:linear-gradient(180deg,#26262a,#1b1b1e);color:#f2f2f2;line-height:1.5}
h3{font-size:22px;margin:4px 0 16px;letter-spacing:.02em}h4{margin:18px 0 8px;color:#ddd}
label{display:block;color:#aaa;font-size:13px;margin:18px 0 7px}
.row{display:flex;gap:8px}input{flex:1;min-width:0;padding:13px 14px;border-radius:14px;border:1px solid #4a4a4d;background:#333336;color:#fff;font-size:16px;outline:none}
input:focus{border-color:#8e8e93}button{padding:13px 20px;border:0;border-radius:14px;background:#f2f2f2;color:#1c1c1e;font-size:16px;font-weight:600}
.rank{display:flex;gap:8px;flex-wrap:wrap}.rank a{flex:1;text-align:center;padding:13px 6px;border-radius:14px;background:#333336;color:#fff;text-decoration:none;font-weight:600;border:1px solid #454549}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.chip{padding:8px 14px;border-radius:8px;background:#3a3a3d;color:#eee;font-size:14px;font-weight:400}.chip.on{background:#f2f2f2;color:#1c1c1e;font-weight:650}.card{display:flex;box-shadow:0 8px 24px rgba(0,0,0,.35);gap:12px;margin:12px 0;background:#2e2e30;border:1px solid #414145;border-radius:18px;padding:14px;align-items:flex-start}
.card img{width:140px;height:auto;object-fit:contain;border-radius:10px;background:#1c1c1e;flex:none}
.info{min-width:0}.t{font-weight:650;line-height:1.45;word-break:break-word}.meta{color:#a7a7ad;font-size:13px;margin:5px 0}
a{color:#d6d6da;text-decoration:none;font-size:14px}.card a{display:inline-block;margin-top:4px;padding:5px 10px;border-radius:999px;background:#3a3a3d}
p{color:#c7c7cc}
</style></head>
<body><h3>我的收藏</h3><p style="color:#aaa;font-size:13px">云同步：各设备填同一个同步码即可互通，至少6位，自己记好。</p><div style="display:flex;gap:8px"><input id="syncCodeInput" placeholder="同步码" style="flex:1;padding:10px;border-radius:8px;border:1px solid #333;background:#1e1e1e;color:#eee;font-size:15px"><button onclick="saveSyncCode()" style="padding:10px 16px;border:0;border-radius:8px;background:#2b6cb0;color:#fff">保存并同步</button></div><p id="syncStatus" style="color:#888;font-size:12px"></p><div id="list"></div><p><a href="/">主页</a></p>
${syncScript()}
<script>
function renderF(){var f=loadF();var h="";
if(f.actors.length){h+="<h4>演员</h4>"+f.actors.map(function(a,i){return '<div class="card"><div class="info"><div class="t">'+a.name+'</div><a href="/actor/'+encodeURIComponent(a.name)+'">作品</a> · <a href="javascript:void(0)" onclick="delA('+i+')">删除</a></div></div>';}).join("");}
if(f.works.length){h+="<h4>作品</h4>"+f.works.map(function(w,i){return '<div class="card"><img src="'+w.cover+'"><div class="info"><div class="t">'+w.code+" "+w.title+'</div><a href="'+w.url+'">详情</a> · <a href="javascript:void(0)" onclick="delW('+i+')">删除</a></div></div>';}).join("");}
document.getElementById("list").innerHTML=h||"<p>还没有收藏。在查询结果里点 ☆收藏，或在演员页收藏演员。</p>";}
function delW(i){var f=loadF();var w=f.works[i];if(w)f.deleted.works[w.code]=Date.now();f.works.splice(i,1);saveF(f);renderF();syncPush();}
function delA(i){var f=loadF();var a=f.actors[i];if(a)f.deleted.actors[a.name]=Date.now();f.actors.splice(i,1);saveF(f);renderF();syncPush();}
function saveSyncCode(){var v=document.getElementById("syncCodeInput").value.trim();if(v.length<6){setStatus("同步码至少6位");return;}localStorage.setItem("javdb_sync_code",v);syncPull();}
document.getElementById("syncCodeInput").value=syncCode();
renderF();syncPull();
</script></body></html>`;
      return $done({ response: { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" }, body: fav } });
    }

    if (path.startsWith("v/")) {
      const vid = path.slice(2).split("/")[0];
      const ck2 = typeof $persistentStore !== "undefined" ? ($persistentStore.read("javdb_cookie") || "") : "";
      let html = "";
      for (const base of MIRRORS) { html = await getOnce(base + "/v/" + vid, "DIRECT"); if (html && /movie-panel-info|video-detail/.test(html)) break; }
      if (!html || !/movie-panel-info|video-detail/.test(html)) html = await getOnce(BASE + "/v/" + vid, "DIRECT", ck2 ? { Cookie: ck2 } : {});
      if (!html) return render("作品详情", [], "没拿到详情页。调试：" + lastDebug);
      const titleM = html.match(/<h2[^>]*class="[^"]*title[^"]*"[^>]*>([\s\S]*?)<\/h2>/) || html.match(/<title>([^<]+)<\/title>/);
      const title = titleM ? clean(titleM[1]).replace(/\s*\|\s*JavDB.*$/, "") : vid;
      const infos = [];
      const infoRe = /<div class="panel-block">([\s\S]*?)<\/div>/g; let im;
      while ((im = infoRe.exec(html)) !== null && infos.length < 20) {
        const txt = clean(im[1]); if (txt && !/磁力|下載|下载/.test(txt)) infos.push(txt);
      }
      const imgs = [], seenI = {};
      const imgRe = /class="tile-item"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g; let gm;
      while ((gm = imgRe.exec(html)) !== null && imgs.length < 30) {
        let large = gm[1].replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'"); if (large.startsWith("//")) large = "https:" + large; if (large.startsWith("/")) large = BASE + large;
        const sm = gm[2].match(/src="([^"]+)"/); let thumb = sm ? sm[1].replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'") : large;
        if (thumb.startsWith("//")) thumb = "https:" + thumb; if (thumb.startsWith("/")) thumb = BASE + thumb;
        if (!seenI[large] && /sample|preview/i.test(large + thumb) && !/\/covers\//.test(large) && !/\/covers\//.test(thumb)) { seenI[large] = 1; imgs.push({ thumb: thumb, large: large }); }
      }
      const vidM = html.match(/id="preview-video"[\s\S]{0,500}?(?:src|data-src)="([^"]+)"/) || html.match(/<source[^>]+src="([^"]+\.mp4[^"]*)"/) || html.match(/data-src="([^"]+\.mp4[^"]*)"/) || html.match(/"(https?:[^"]+\.mp4[^"]*)"/);
      const trailer = vidM ? vidM[1].replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'") : "";
      const reviews = [];
      const revRe = /class="review-item"[^>]*>([\s\S]*?)(?=class="review-item"|<\/section>|$)/g; let rm;
      while ((rm = revRe.exec(html)) !== null && reviews.length < 30) { const t = clean(rm[1]); if (t.length > 2) reviews.push(t.slice(0, 600)); }
      const body = `<!DOCTYPE html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>*{box-sizing:border-box}body{font-family:-apple-system,sans-serif;margin:0 auto;max-width:760px;padding:18px 14px 36px;background:linear-gradient(180deg,#26262a,#1b1b1e);color:#f2f2f2;line-height:1.55}h3{font-size:20px;line-height:1.45}.cover{width:100%;border-radius:16px}.info{background:#2e2e30;border:1px solid #414145;border-radius:16px;padding:6px 14px;margin:14px 0}.info div{padding:8px 0;border-bottom:1px solid #3a3a3d}.info div:last-child{border:0}.grid{display:grid;grid-template-columns:1fr 1fr 1fr;gap:3px;background:#2e2e30;padding:6px;border-radius:12px}.grid img{width:100%;border-radius:4px;aspect-ratio:4/3;object-fit:cover;background:#1c1c1e}#lb{display:none;position:fixed;inset:0;background:rgba(0,0,0,.94);z-index:99;align-items:center;justify-content:center;padding:12px}#lb img{max-width:100%;max-height:100%;border-radius:12px}#lb button{position:absolute;top:50%;transform:translateY(-50%);width:44px;height:64px;border:0;border-radius:12px;background:rgba(60,60,64,.85);color:#fff;font-size:30px}#lbp{left:8px}#lbn{right:8px}#lbc{position:absolute;bottom:18px;left:0;right:0;text-align:center;color:#ddd}video{width:100%;border-radius:16px;background:#000}.rev{background:#2e2e30;border-radius:14px;padding:12px;margin:10px 0;color:#ddd}a{color:#d6d6da}h4{margin:20px 0 10px}</style></head><body>
      <h3>${esc(title)}</h3><p><a href="javascript:void(0)" onclick="favWork(this)" data-code="${esc(title.split(" ")[0])}" data-title="${esc(title)}" data-cover="${esc(coverUrl(vid))}" data-url="${esc(BASE + "/v/" + vid)}">☆收藏</a></p>${syncScript()}
      <img class="cover" src="${esc(coverUrl(vid))}">
      ${trailer ? `<h4>预告</h4><video controls playsinline preload="auto" referrerpolicy="unsafe-url" poster="${esc(coverUrl(vid))}" src="${esc(trailer)}"></video><p><a href="${esc(trailer)}">打不开点这里打开预告</a></p>` : `<h4>预告</h4><p>原站此片未提供预告，或需登录后在原站看。</p>`}
      <h4>详细介绍</h4><div class="info">${infos.map(x => `<div>${esc(x)}</div>`).join("") || "<div>暂无</div>"}</div>
      ${imgs.length ? `<h4>照片（${imgs.length}）</h4><div class="grid">${imgs.map(u => `<img loading="lazy" src="${esc(u.thumb)}" data-large="${esc(u.large)}" onclick="showImg(this)">`).join("")}</div><div id="lb"><button id="lbp" onclick="navImg(-1,event)">‹</button><img id="lbi"><button id="lbn" onclick="navImg(1,event)">›</button><span id="lbc"></span></div><script>var curI=0;function imgs(){return document.querySelectorAll('.grid img');}function showImg(el){var a=imgs();for(var i=0;i<a.length;i++)if(a[i]===el)curI=i;updImg();document.getElementById('lb').style.display='flex';}function updImg(){var a=imgs();document.getElementById('lbi').src=a[curI].dataset.large;document.getElementById('lbc').textContent=(curI+1)+' / '+a.length;}function navImg(d,e){e.stopPropagation();var a=imgs();curI=(curI+d+a.length)%a.length;updImg();}document.getElementById('lb').addEventListener('click',function(e){if(e.target.id==='lb'||e.target.id==='lbi')this.style.display='none';});var tx=0,ty=0;document.getElementById('lb').addEventListener('touchstart',function(e){tx=e.touches[0].clientX;ty=e.touches[0].clientY;});document.getElementById('lb').addEventListener('touchend',function(e){var dx=e.changedTouches[0].clientX-tx;var dy=e.changedTouches[0].clientY-ty;if(dy>60){document.getElementById('lb').style.display='none';}else if(dx>40)navImg(-1,e);else if(dx<-40)navImg(1,e);});<\/script>` : ""}
      <h4>短评（${reviews.length}）</h4>${reviews.length ? reviews.map(r => `<div class="rev">${esc(r)}</div>`).join("") : "<p>没读到评论，可能需要登录或暂无评论。</p>"}
      <p><a href="/">主页</a> · <a href="${esc(BASE + "/v/" + vid)}">原站详情</a></p><script>document.querySelectorAll("h3").forEach(function(el){var m=el.textContent.match(/^([A-Z0-9-]+)\s+(.*)$/);if(!m)return;fetch("https://translate.googleapis.com/translate_a/single?client=gtx&sl=ja&tl=zh-CN&dt=t&q="+encodeURIComponent(m[2])).then(function(r){return r.json();}).then(function(j){var t=j[0].map(function(x){return x[0];}).join("");if(t)el.textContent=m[1]+" "+t;}).catch(function(){});});<\/script></body></html>`;
      return $done({ response: { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" }, body: body } });
    }

    if (path === "updates") {
      const ck = typeof $persistentStore !== "undefined" ? ($persistentStore.read("javdb_cookie") || "") : "";
      if (!ck) return render("收藏演员新作", [], "还没拿到登录状态：先在 Safari 打开 javdb.com 登录您的账号，再回来刷新本页。");
      const ua3 = $persistentStore.read("javdb_ua") || UA; let coll = await getOnce(BASE + "/users/collection_actors", "DIRECT", { Cookie: ck, "User-Agent": ua3 });
      if (!coll || !/\/actors\//.test(coll)) coll = await getOnce(BASE + "/users/collection_actors", "兜底切换", { Cookie: ck, "User-Agent": ua3 });
      const actors = [], seenA = {};
      const are = /href="\/actors\/([A-Za-z0-9]+)"/g; let am2;
      while ((am2 = are.exec(coll)) !== null && actors.length < 30) {
        const id = am2[1]; if (seenA[id] || !/[A-Z0-9]/.test(id)) continue;
        const block = coll.slice(am2.index, am2.index + 800);
        const nmM = block.match(/<strong[^>]*>([^<]+)<\/strong>/) || block.match(/alt="([^"]+)"/) || block.match(/>([^<]{2,30})</);
        const nm = nmM ? clean(nmM[1]) : id;
        if (/演员|演員|库|庫|歐美|欧美/.test(nm)) continue;
        seenA[id] = 1; actors.push({ id: id, name: nm });
      }
      if (!actors.length) return render("收藏演员新作", [], "没读到收藏演员。登录状态长度 " + ck.length + "，字段：" + ck.split(";").map(x=>x.split("=")[0].trim()).join(",") + "。调试：" + lastDebug);
      const all = [];
      for (const a of actors.slice(0, 20)) {
        const pg = await get("/actors/" + a.id + "?page=1");
        parseList(pg, 3).forEach(w => { w.title = "【" + a.name + "】" + w.title; all.push(w); });
        await new Promise(r => setTimeout(r, 800));
      }
      all.sort((x, y) => (y.date || "").localeCompare(x.date || ""));
      return render("收藏演员最近新作（" + actors.length + " 位）", all.slice(0, 60), "按发行日期从新到旧，每位取最新 3 部");
    }

    if (path.startsWith("rank/")) {
      const period = path.split("/")[1] || "daily";
      const names = { daily: "日榜", weekly: "周榜", monthly: "月榜" };
      const page = await get("/rankings/movies?p=" + period + "&t=censored");
      return render("有码" + (names[period] || period), parseList(page, 20));
    }
    if (path.startsWith("actor/")) {
      const name = path.slice(6);
      let actorId = /^[A-Za-z0-9]{3,10}$/.test(name) ? name : "";
      if (!actorId) {
        const page = await get("/search?q=" + encodeURIComponent(name) + "&f=all");
        const re = /href="\/actors\/([A-Za-z0-9]+)"[^>]*>([^<]+)</g;
        let am;
        while ((am = re.exec(page)) !== null) {
          if (clean(am[2]) === name) { actorId = am[1]; break; }
          if (!actorId) actorId = am[1];
        }
      }
      if (!actorId) return render("演员 " + name, [], "没找到这个演员");
      const page = await get("/actors/" + actorId + "?page=1");
      return render("演员 " + name + " 作品", parseList(page, 20), "更多页: " + BASE + "/actors/" + actorId + "?page=2");
    }
    // 番号查询（f=all，f=code 会返回暂无内容）
    const code = path;
    const page = await get("/search?q=" + encodeURIComponent(code) + "&f=all");
    const movies = parseList(page, 10);
    const norm = (s) => String(s || "").toUpperCase().replace(/-/g, "");
    const exact = movies.filter((x) => norm(x.code) === norm(code));
    const list = exact.length ? exact.concat(movies.filter((x) => x !== exact[0])) : movies;
    if (list.length) {
      const detail = await get("/v/" + list[0].id);
      const actors = [];
      const re = /href="\/actors\/([A-Za-z0-9]+)"[^>]*>([^<]+)</g;
      let am;
      while ((am = re.exec(detail)) !== null) {
        const n = clean(am[2]);
        if (n && actors.indexOf(n) < 0) actors.push(n);
      }
      list[0].actors = actors.slice(0, 10);
      const s = detail.match(/(?:評分|评分)[^0-9]*(\d\.\d{1,2})/);
      if (s) list[0].score = s[1];
    }
    return render("番号 " + code, list);
  } catch (e) {
    $done({ response: { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" },
      body: "<meta charset=utf-8>查询出错: " + esc(e && e.message || e) } });
  }
})();
