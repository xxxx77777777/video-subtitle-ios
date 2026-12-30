// JSTV 自动识别季数：监听苹果CMS采集站详情返回与播放 share 请求
var MAP_KEY = "danmu_jstv_playmap_v1";
var LAST_KEY = "danmu_jstv_lastplay_v1";
function seasonNum(t) {
  t = String(t || "");
  var cn = { "一":1,"二":2,"三":3,"四":4,"五":5,"六":6,"七":7,"八":8,"九":9,"十":10 };
  var m = t.match(/第\s*([0-9]+|[一二三四五六七八九十])\s*季/);
  if (m) return cn[m[1]] || parseInt(m[1], 10) || 1;
  m = t.match(/[Ss](?:eason)?\s*([0-9]{1,2})\b/);
  if (m) return parseInt(m[1], 10) || 1;
  return 1;
}
try {
  var url = $request.url || "";
  if (/\/share\/[0-9a-fA-F]{16,}/.test(url)) {
    var hash = (url.match(/\/share\/([0-9a-fA-F]{16,})/) || [])[1] || "";
    $persistentStore.write(JSON.stringify({ hash: hash.toLowerCase(), url: url, t: Date.now() }), LAST_KEY);
    console.log("[本地弹幕] JSTV自动识别 记录播放share: " + hash.slice(0, 8));
  } else if (typeof $response !== "undefined" && $response.body) {
    var data = JSON.parse($response.body);
    var list = (data && data.list) || [];
    if (list.length) {
      var map = {};
      try { map = JSON.parse($persistentStore.read(MAP_KEY) || "{}"); } catch (e) {}
      var added = 0;
      list.forEach(function (v) {
        var name = v.vod_name || "";
        var season = seasonNum(name);
        String(v.vod_play_url || "").split("#").forEach(function (part) {
          var seg = part.split("$");
          if (seg.length < 2) return;
          var epName = seg[0], playUrl = seg.slice(1).join("$");
          var h = (playUrl.match(/\/share\/([0-9a-fA-F]{16,})/) || [])[1];
          if (!h) return;
          var ep = parseInt((epName.match(/[0-9]+/) || ["0"])[0], 10) || 0;
          map[h.toLowerCase()] = { name: name, season: season, ep: ep, t: Date.now() };
          added++;
        });
      });
      var keys = Object.keys(map).sort(function (a, b) { return (map[a].t || 0) - (map[b].t || 0); });
      while (keys.length > 2000) { delete map[keys.shift()]; }
      $persistentStore.write(JSON.stringify(map), MAP_KEY);
      console.log("[本地弹幕] JSTV自动识别 采集站详情 " + list.length + " 部, 记录播放地址 " + added + " 条: " + list.slice(0, 5).map(function (v) { return v.vod_name; }).join(" / "));
    }
  }
} catch (e) {
  console.log("[本地弹幕] JSTV自动识别 异常: " + (e && e.message ? e.message : e));
}
$done({});
