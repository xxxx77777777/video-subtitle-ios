/*
 * JavDB 查询 - Loon 版
 * 浏览器打开 https://javdb.query/番号   例 https://javdb.query/SNOS-334
 *            https://javdb.query/rank/daily|weekly|monthly
 *            https://javdb.query/actor/演员名
 * 脚本拦截请求，用手机自己的网络请求 javdb.com 解析后返回结果页。
 * 只查资料/排行/演员作品，不抓下载链接，不处理登录与评论。
 */
const BASE = "https://javdb.com";
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

function esc(s) {
  return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function clean(s) {
  return String(s || "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}
function coverUrl(id) {
  return id ? "https://c0.jdbstatic.com/covers/" + id.slice(0, 2).toLowerCase() + "/" + id + ".jpg" : "";
}
let lastDebug = "";
function get(path) {
  return new Promise((resolve) => {
    $httpClient.get({
      url: path.startsWith("http") ? path : BASE + path,
      headers: { "User-Agent": UA, "Accept-Language": "zh-CN,zh;q=0.9,ja;q=0.8" },
      timeout: 20
    }, (err, resp, data) => {
      const body = data || "";
      lastDebug = "状态 " + (resp ? resp.status : "?") + " · 长度 " + body.length +
        (err ? " · 错误 " + err : "") + " · 开头: " + clean(body.slice(0, 300));
      resolve(err ? "" : body);
    });
  });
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
                   cover: coverUrl(id), url: BASE + "/v/" + id };
    const t = block.match(/<strong[^>]*>([^<]+)<\/strong>\s*([^<]*)/);
    if (t) { item.code = clean(t[1]); item.title = clean(t[2]); }
    if (!item.title) { const tt = block.match(/title="([^"]+)"/); if (tt) item.title = clean(tt[1]); }
    const c = block.match(/<img[^>]+src="([^"]*covers\/[^"]+)"/);
    if (c) item.cover = c[1].replace(/&amp;/g, "&");
    const d = block.match(/(\d{4}-\d{2}-\d{2})/);
    if (d) item.date = d[1];
    const du = block.match(/(\d+)\s*(?:分鐘|分钟|分)/);
    if (du) item.duration = du[1] + "分钟";
    const s = block.replace(/\d{4}-\d{2}-\d{2}/g, "").match(/(\d\.\d{1,2})/);
    if (s && parseFloat(s[1]) > 0 && parseFloat(s[1]) <= 5) item.score = s[1];
    movies.push(item);
  }
  return movies;
}
function render(title, movies, note) {
  const cards = movies.map((it, i) => `
    <div class="card">
      <img src="${esc(it.cover)}" loading="lazy">
      <div class="info">
        <div class="t">${i + 1}. ${esc(it.code)} ${esc(it.title)}</div>
        <div class="meta">${esc([it.date, it.duration, it.score ? "评分 " + it.score : ""].filter(Boolean).join(" | "))}</div>
        ${it.actors && it.actors.length ? `<div class="meta">演员: ${esc(it.actors.join("、"))}</div>` : ""}
        <a href="${esc(it.url)}">详情</a> · <a href="${esc(it.cover)}">封面</a>
      </div>
    </div>`).join("");
  const body = `<!DOCTYPE html><html lang="zh"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{font-family:-apple-system,sans-serif;margin:12px;background:#111;color:#eee}
.card{display:flex;gap:10px;margin:12px 0;background:#1e1e1e;border-radius:10px;padding:10px}
.card img{width:110px;height:auto;border-radius:6px;object-fit:cover}
.t{font-weight:600;line-height:1.4}.meta{color:#aaa;font-size:13px;margin:4px 0}
a{color:#6ab0ff;text-decoration:none;font-size:14px}</style></head>
<body><h3>${esc(title)}</h3>${note ? `<p style="color:#aaa">${esc(note)}</p>` : ""}
${cards || "<p>没解析到作品。调试信息：" + esc(lastDebug) + "</p>"}
<p style="color:#888;font-size:12px">javdb.query/SNOS-334 查番号 · javdb.query/rank/daily 排行 · javdb.query/actor/演员名</p>
</body></html>`;
  $done({ response: { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" }, body: body } });
}

(async () => {
  try {
    const url = $request.url || "";
    const path = decodeURIComponent(url.replace(/^https?:\/\/javdb\.query\/?/, "")).replace(/\/$/, "");
    if (!path) {
      const home = `<!DOCTYPE html><html lang="zh"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>JavDB 查询</title>
<style>body{font-family:-apple-system,sans-serif;margin:16px;background:#111;color:#eee}
h3{margin:8px 0 16px}label{display:block;color:#aaa;font-size:13px;margin:14px 0 6px}
.row{display:flex;gap:8px}input{flex:1;padding:12px;border-radius:10px;border:1px solid #333;background:#1e1e1e;color:#eee;font-size:16px}
button{padding:12px 18px;border:0;border-radius:10px;background:#2b6cb0;color:#fff;font-size:16px}
.rank{display:flex;gap:8px;margin-top:6px}.rank a{flex:1;text-align:center;padding:12px 0;border-radius:10px;background:#1e1e1e;color:#6ab0ff;text-decoration:none}</style></head>
<body><h3>JavDB 查询</h3>
<label>番号查询</label><div class="row"><input id="code" placeholder="如 SNOS-334" autocapitalize="characters"><button onclick="go('code','/')">查询</button></div>
<label>演员作品</label><div class="row"><input id="actor" placeholder="如 瀬戸環奈"><button onclick="go('actor','/actor/')">查询</button></div>
<label>有码排行榜</label><div class="rank"><a href="/rank/daily">日榜</a><a href="/rank/weekly">周榜</a><a href="/rank/monthly">月榜</a></div>
<script>function go(id,prefix){var v=document.getElementById(id).value.trim();if(v)location.href=prefix+encodeURIComponent(v);}</script>
</body></html>`;
      return $done({ response: { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" }, body: home } });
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
