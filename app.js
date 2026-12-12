"use strict";
const $ = (s) => document.querySelector(s),
  main = $("main"),
  modal = $("dialog"),
  esc = (v) =>
    String(v ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    ),
  icon = (n) => '<i data-lucide="' + n + '"></i>',
  icons = () => lucide.createIcons(),
  uid = () => Math.random().toString(36).slice(2),
  yen = (n) => "¥" + n.toLocaleString("ja-JP");
const tabs = ["ホーム", "持ち物", "マップ", "配置", "記録", "ギア", "費用"],
  glyph = [
    "house",
    "shopping-bag",
    "map-pin",
    "tent",
    "notebook-text",
    "backpack",
    "coins",
  ];
const btn = (text, act, cl = "", label = "") =>
    `<button type="button" class="${cl}" onclick="${act}" aria-label="${label || text.replace(/<[^>]+>/g, "") || "開く"}">${text}</button>`,
  ib = (name, act, label) => btn(icon(name), act, "", label);
const head = (title, right = "", back = false) =>
  `<header>${back ? ib("arrow-left", "go(0)", "ホームへ") : ""}<h1 class="grow">${title}</h1>${right}</header>`;
const field = (name, label, val = "", type = "text", extra = "") =>
    `<label>${label}<input name="${name}" type="${type}" value="${esc(val)}" ${extra}></label>`,
  sel = (name, label, options, val) =>
    `<label>${label}<select name="${name}">${options.map(([k, v]) => `<option value="${esc(k)}" ${k == val ? "selected" : ""}>${esc(v)}</option>`).join("")}</select></label>`,
  check = (n, l, v) =>
    `<label class="flex"><input type="checkbox" name="${n}" ${v ? "checked" : ""}>${l}</label>`,
  note = (n, l, v) =>
    `<label>${l}<textarea name="${n}">${esc(v)}</textarea></label>`;
let timer;
function toast(msg) {
  clearTimeout(timer);
  $("aside").textContent = msg;
  timer = setTimeout(() => ($("aside").textContent = ""), 3500);
}
function form(title, body, submit, action = "保存") {
  modal.innerHTML =
    head(title, ib("x", "modal.close()", "閉じる")) +
    "<form>" +
    body +
    '<p class="warn"></p><button class="primary wide">' +
    action +
    "</button></form>";
  icons();
  modal.showModal();
  $("form").onsubmit = async (e) => {
    e.preventDefault();
    let f = e.target;
    f.lastChild.disabled = true;
    try {
      let next = await submit(Object.fromEntries(new FormData(f)));
      modal.close();
      save();
      render();
      if (typeof next === "function") next();
    } catch (err) {
      $("form p.warn").textContent = err.message;
    } finally {
      f.lastChild.disabled = false;
    }
  };
}
const defaults = [
  "テント",
  "ペグ",
  "ハンマー",
  "寝袋",
  "マット",
  "クーラー",
  "マグ",
  "グリドル",
  "ランタン",
  "チェア",
  "テーブル",
  "ゴミ袋",
];
function trip(name = "", start = "", end = "", site = "") {
  return {
    id: uid(),
    name,
    start,
    end,
    site,
    items: {},
    costs: [],
    people: 2,
    photos: [],
    plan: { w: 10, h: 10, objects: [] },
  };
}
function init() {
  let t = trip(),
    gear = defaults.map((name, i) => ({
      id: uid(),
      name,
      cat: ["設営", "寝具", "調理", "照明", "家具", "その他"][
        i < 3 ? 0 : i < 5 ? 1 : i < 8 ? 2 : i < 9 ? 3 : i < 11 ? 4 : 5
      ],
      box: "未分類",
    }));
  gear.forEach((g) => (t.items[g.id] = false));
  return { gear, sites: [], trips: [t], current: t.id };
}
let data = init(),
  db,
  page = 0,
  t,
  site,
  mode = 0,
  only = false,
  map,
  selected = "",
  center = [35.4, 137.35],
  zoom = 8;
const openDB = indexedDB.open("camp-log-v1", 1);
openDB.onupgradeneeded = () => openDB.result.createObjectStore("state");
openDB.onsuccess = () => {
  db = openDB.result;
  const q = db.transaction("state").objectStore("state").get("all");
  q.onsuccess = () => {
    data = q.result || data;
    render();
  };
  q.onerror = () => alert("保存データを読めませんでした");
};
openDB.onerror = () => {
  alert("端末保存が無効です。ブラウザの設定をご確認ください");
  render();
};
function save() {
  if (!db) return;
  let tx = db.transaction("state", "readwrite");
  tx.objectStore("state").put(data, "all");
  tx.onabort = () =>
    alert("保存できませんでした。端末の空き容量をご確認ください");
}
function go(n) {
  page = n;
  render();
  window.scrollTo(0, 0);
}
function render() {
  if (map) {
    map.remove();
    map = null;
  }
  t = data.trips.find((a) => a.id === data.current);
  site = data.sites.find((s) => s.id === t.site);
  $("nav").innerHTML = tabs
    .slice(0, 5)
    .map((v, i) =>
      btn(icon(glyph[i]) + v, "go(" + i + ")", i === page ? "active" : ""),
    )
    .join("");
  main.innerHTML = [home, pack, places, layout, logs, gears, costs][page]();
  icons();
  if (page === 2) showMap();
  if (page === 3) draw();
  if (page === 0 && site) weather();
}
function switchTrip(id) {
  data.current = id;
  selected = "";
  save();
  go(0);
}
function tripForm(fresh = false, sid = "") {
  const a = fresh ? trip("", "", "", sid) : t;
  form(
    fresh ? "予定を追加" : "予定を編集",
    field(
      "name",
      "キャンプ名",
      a.name,
      "text",
      'placeholder="キャンプ場名を使用"',
    ) +
      sel(
        "site",
        "場所",
        [["", "未設定"], ...data.sites.map((s) => [s.id, s.name])],
        a.site,
      ) +
      btn("マップで場所を登録", "modal.close();go(2)", "blue") +
      field("start", "出発日", a.start, "date", "required") +
      field("end", "帰宅日", a.end, "date", "required") +
      field("people", "人数", a.people, "number", "min=1 max=100 required") +
      (fresh ? check("copy", "今回の持ち物を引き継ぐ", true) : ""),
    (f) => {
      if (f.end < f.start) throw Error("帰宅日を確認してください");
      Object.assign(a, {
        name:
          f.name.trim() ||
          data.sites.find((s) => s.id === f.site)?.name ||
          "キャンプ",
        start: f.start,
        end: f.end,
        people: +f.people,
        site: f.site,
      });
      if (fresh) {
        data.gear
          .filter((g) => !f.copy || g.id in t.items || g.fixed)
          .forEach((g) => (a.items[g.id] = !!g.fixed));
        data.trips.unshift(a);
        data.current = a.id;
        selected = "";
      }
      return () => go(0);
    },
  );
}
const dates = (a) =>
  a.start
    ? a.start.replaceAll("-", "/") + " – " + a.end.slice(5).replace("-", "/")
    : "日程を設定";
function progress() {
  let list = Object.values(t.items),
    n = list.filter(Boolean).length,
    p = list.length ? Math.round((n / list.length) * 100) : 0;
  return btn(
    icon("backpack") +
      `<div class="grow">積み込み<div class="num">${n}<span style="font-size:19px"> / ${list.length}</span></div></div><div class="ring" style="background:conic-gradient(var(--blue) ${p}%,var(--line) 0)"><b>${p}%</b></div>`,
    page === 0 ? "only=true;go(1)" : "only=!only;render()",
    "card row wide",
    "未積載を確認",
  );
}
function topo() {
  return `<div class="hero"><svg viewBox="0 0 420 220" preserveAspectRatio="xMidYMid slice"><rect width="420" height="220" fill="#eef7ff"/><path fill="#aed6ff" d="M430 12Q380 0 350 46T280 79Q241 93 273 112T344 143Q375 167 435 119Z"/>${Array.from({ length: 68 }, (_, i) => `<path transform="translate(${i * 11 - 320} 0)" fill="none" stroke="#86bbff" stroke-width="${i % 5 ? 0.7 : 1.4}" d="M80 250 C40 186 238 184 168 128 S205 54 248 -20"/>`).join("")}</svg><div class="pin">${icon("tent")}</div></div>`;
}
function home() {
  return (
    head(
      '<span class="flex" style="letter-spacing:.5px">' +
        icon("mountain") +
        " CAMP LOG</span>",
      ib("plus", "tripForm(true)", "予定を追加") +
        ib("settings", "settings()", "設定"),
    ) +
    topo() +
    btn(
      `<div class="grow"><small>選択中のキャンプ</small><h1>${esc(t.name || "キャンプを計画")}</h1><div class="flex">${icon("calendar-days")}${dates(t)}</div></div>` +
        icon("chevron-right"),
      "tripForm()",
      "card trip row wide",
    ) +
    `<section id="weather" class="card">${site ? "天気を取得中…" : btn(icon("map-pin") + "場所を登録して天気を表示", "go(2)", "wide blue")}</section>` +
    progress() +
    '<div class="grid">' +
    [5, 6]
      .map((i) =>
        btn(
          icon(glyph[i]) + tabs[i] + icon("chevron-right"),
          "go(" + i + ")",
          "card row",
        ),
      )
      .join("") +
    "</div>" +
    btn("予定・記録を切り替える", "go(4)", "wide blue")
  );
}
async function weather() {
  const el = $("#weather"),
    now = new Date(Date.now() + 32400000).toISOString().slice(0, 10),
    day = t.start > now ? t.start : now;
  if ((Date.parse(day) - Date.parse(now)) / 86400000 > 15) {
    el.textContent = "出発日の予報は15日前から表示します";
    return;
  }
  try {
    let r = await fetch(
        "https://api.open-meteo.com/v1/forecast?latitude=" +
          site.lat +
          "&longitude=" +
          site.lng +
          "&daily=temperature_2m_max,temperature_2m_min,wind_speed_10m_max,sunset,weather_code&wind_speed_unit=ms&timezone=Asia%2FTokyo&start_date=" +
          day +
          "&end_date=" +
          day,
        { signal: AbortSignal.timeout(10000) },
      ),
      d = (await r.json()).daily,
      c = d.weather_code[0],
      w =
        c === 0
          ? "晴れ"
          : c < 3
            ? "晴れ時々曇り"
            : c === 3
              ? "曇り"
              : c <= 48
                ? "霧"
                : c >= 95
                  ? "雷雨"
                  : (c >= 71 && c <= 77) || c >= 85
                    ? "雪"
                    : "雨";
    if (Object.values(d).some((a) => a[0] == null)) throw Error();
    el.innerHTML = `<div class="row"><small>${day.slice(5).replace("-", "/")} の予報</small><small><a href="https://open-meteo.com/" target="_blank">Open-Meteo</a></small></div><div class="row weather" style="margin-top:10px">${[
      [
        c < 3 ? "sun" : "cloud",
        w,
        Math.round(d.temperature_2m_max[0]) +
          " / " +
          Math.round(d.temperature_2m_min[0]) +
          "°C",
      ],
      ["wind", "最大風速", d.wind_speed_10m_max[0] + " m/s"],
      ["sunset", "日没", d.sunset[0].slice(-5)],
    ]
      .map(
        ([i, k, v]) =>
          "<div>" + icon(i) + "<small>" + k + "</small><b>" + v + "</b></div>",
      )
      .join("")}</div>`;
    icons();
  } catch {
    el.innerHTML =
      "予報を取得できません。" + btn("再試行", "weather()", "blue");
  }
}
function pack() {
  const groups = Object.create(null);
  for (const g of data.gear)
    if (g.id in t.items && (!only || !t.items[g.id]))
      (groups[mode ? g.box : g.cat] ??= []).push(g);
  return (
    head(
      "持ち物",
      btn("リスト編集", "chooseGear()", "blue") +
        ib("plus", "editGear()", "ギアを追加"),
    ) +
    progress() +
    `<div class="tabs">${["種類別", "収納場所別"].map((x, i) => btn(x, "mode=" + i + ";render()", mode === i ? "active" : "")).join("")}</div><div class="row"><label class="flex"><input type="checkbox" onchange="only=this.checked;render()" ${only ? "checked" : ""}>未積載のみ</label>${btn("撤収チェックへ", "resetPack()", "blue")}</div>` +
    (Object.entries(groups)
      .map(
        ([k, v]) =>
          `<details open><summary>${esc(k)}　<small>${v.length} 点</small></summary>${v.map((g) => `<div class="flex item"><input aria-label="${esc(g.name)}" type="checkbox" ${t.items[g.id] ? "checked" : ""} onchange="toggleGear('${g.id}',this.checked)">${btn(gearLabel(g), "editGear('" + g.id + "')", "grow")}${icon("chevron-right")}</div>`).join("")}</details>`,
      )
      .join("") ||
      '<p class="card">' +
        (Object.keys(t.items).length
          ? "すべて積載済みです"
          : "リスト編集から道具を選んでください") +
        "</p>") +
    btn("ギア管理", "go(5)", "wide soft")
  );
}
function toggleGear(id, v) {
  let closed = [...document.querySelectorAll("details:not([open])")].map(
    (d) => d.innerText.split("　")[0],
  );
  t.items[id] = v;
  save();
  render();
  document.querySelectorAll("details").forEach((d) => {
    if (closed.includes(d.innerText.split("　")[0])) d.open = false;
  });
}
function resetPack() {
  if (confirm("積みっぱなし以外のチェックを外して、撤収用に再確認しますか？")) {
    for (let g of data.gear) if (g.id in t.items) t.items[g.id] = !!g.fixed;
    only = false;
    save();
    render();
  }
}
function chooseGear() {
  form(
    "今回持っていく道具",
    data.gear.map((g) => check(g.id, esc(g.name), g.id in t.items)).join(""),
    (f) => {
      t.items = Object.fromEntries(
        data.gear
          .filter((g) => f[g.id])
          .map((g) => [g.id, t.items[g.id] ?? !!g.fixed]),
      );
      only = false;
    },
  );
}
function gearLabel(g) {
  return (
    (g.photo
      ? '<img class="thumb" src="' + g.photo + '">'
      : icon(
          {
            設営: "tent",
            調理: "cooking-pot",
            寝具: "bed",
            家具: "armchair",
            照明: "lamp",
          }[g.cat] || "box",
        )) +
    "<div>" +
    esc(g.name) +
    (g.fixed ? "<br><small>積みっぱなし</small>" : "") +
    "</div>"
  );
}
function gears() {
  return (
    head("ギア", ib("plus", "editGear()", "ギアを追加"), true) +
    btn(icon("download") + "取り込み", "importCode()", "soft wide") +
    "<small>所有ギア " +
    data.gear.length +
    " 点　購入額 " +
    yen(data.gear.reduce((s, g) => s + (g.price || 0), 0)) +
    '</small><div class="card">' +
    data.gear
      .map((g) =>
        btn(
          gearLabel(g) +
            '<small style="margin-left:auto">' +
            esc(g.box) +
            "<br>持ち物登録 " +
            data.trips.filter((a) => g.id in a.items).length +
            " 回</small>",
          "editGear('" + g.id + "')",
          "item wide",
        ),
      )
      .join("") +
    "</div>"
  );
}
async function picture(file) {
  if (!file?.size) return "";
  let img = await createImageBitmap(file),
    canvas = document.createElement("canvas"),
    r = Math.min(1, 1280 / Math.max(img.width, img.height));
  canvas.width = img.width * r;
  canvas.height = img.height * r;
  canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  return canvas.toDataURL("image/jpeg", 0.82);
}
function editGear(id) {
  const g = data.gear.find((x) => x.id === id) || { id: uid() };
  form(
    id ? "ギアを編集" : "ギアを追加",
    field("name", "名前", g.name, "text", "required") +
      field("cat", "種類", g.cat || "その他") +
      field("box", "収納場所", g.box || "未分類") +
      field("price", "購入金額（円）", g.price, "number", "min=0") +
      field("photo", "写真", "", "file", 'accept="image/*"') +
      check("fixed", "車に積みっぱなし", g.fixed) +
      check("take", "今回のリストに含める", !id || id in t.items) +
      (id ? btn("ギアを削除", "dropGear('" + id + "')", "warn") : ""),
    async (f) => {
      const photo = (await picture(f.photo)) || g.photo;
      Object.assign(g, {
        name: f.name,
        cat: f.cat || "その他",
        box: f.box || "未分類",
        price: +f.price,
        fixed: !!f.fixed,
        photo,
      });
      if (!id) data.gear.push(g);
      if (f.take) t.items[g.id] = g.fixed || !!t.items[g.id];
      else delete t.items[g.id];
    },
  );
}
function dropGear(id) {
  if (confirm("全キャンプの持ち物からも削除しますか？")) {
    data.gear = data.gear.filter((x) => x.id !== id);
    data.trips.forEach((a) => delete a.items[id]);
    modal.close();
    save();
    render();
  }
}
function places() {
  return (
    head(
      "マップ",
      ib("locate-fixed", "locate()", "現在地") +
        ib("plus", "placeForm()", "場所を登録"),
    ) +
    '<div id="map"></div><small>地図をタップして登録。＋から緯度・経度も入力できます。</small><div class="flex" style="margin-top:12px"><input style="margin:0" placeholder="地名・住所を検索" id="query" onkeydown="if(event.key===\'Enter\')searchPlace()">' +
    ib("search", "searchPlace()", "検索") +
    '</div><div id="hits"></div>' +
    data.sites
      .map(
        (s) =>
          `<div class="card"><div class="row"><h2>${esc(s.name)}</h2>${ib("pencil", "placeForm('" + s.id + "')", "編集")}</div><small>${s.visited ? "訪問済み" : "行きたい"} · ${data.trips.filter((a) => a.site === s.id && a.logged).length} 件の記録</small><div class="row">${btn("地図で見る", "map.setView([" + s.lat + "," + s.lng + "],15)", "blue")}${btn("今回の場所に設定", "useSite('" + s.id + "')", "soft")}</div></div>`,
      )
      .join("")
  );
}
function showMap() {
  map = L.map("map", { attributionControl: true }).setView(center, zoom);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution:
      '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
  map.on("moveend", () => {
    let p = map.getCenter();
    center = [p.lat, p.lng];
    zoom = map.getZoom();
  });
  map.on("click", (e) => placeForm("", e.latlng.lat, e.latlng.lng));
  data.sites.forEach((s) =>
    L.circleMarker([s.lat, s.lng], {
      radius: 10,
      color: "white",
      fillColor: s.visited ? "#07817c" : "#1457ed",
      fillOpacity: 1,
    })
      .bindTooltip(esc(s.name))
      .on("click", () => placeForm(s.id))
      .addTo(map),
  );
}
function locate() {
  navigator.geolocation.getCurrentPosition(
    (p) => map?.setView([p.coords.latitude, p.coords.longitude], 14),
    () => toast("位置情報を取得できません"),
  );
}
async function searchPlace() {
  let q = $("#query").value.trim(),
    el = $("#hits");
  if (!q) return;
  el.textContent = "検索中…";
  try {
    let r = await fetch(
        "https://msearch.gsi.go.jp/address-search/AddressSearch?q=" +
          encodeURIComponent(q),
      ),
      list = await r.json();
    el.innerHTML =
      list
        .slice(0, 5)
        .map((s) =>
          btn(
            esc(s.properties.title),
            "map.setView([" +
              s.geometry.coordinates.slice(0, 2).reverse().map(Number) +
              "],15)",
            "wide blue",
          ),
        )
        .join("") || "該当なし。地図から選択してください";
  } catch {
    el.textContent = "検索できません。地図から選択してください";
  }
}
function useSite(id) {
  t.site = id;
  if (!t.name || data.sites.some((s) => s.name === t.name))
    t.name = data.sites.find((s) => s.id === id).name;
  save();
  go(0);
}
function placeForm(id, lat = center[0], lng = center[1]) {
  let s = data.sites.find((s) => s.id === id) || { id: uid(), lat, lng };
  form(
    "キャンプ場",
    field("name", "名称", s.name, "text", "required") +
      field(
        "lat",
        "緯度",
        s.lat,
        "number",
        "step=any min=-90 max=90 required",
      ) +
      field(
        "lng",
        "経度",
        s.lng,
        "number",
        "step=any min=-180 max=180 required",
      ) +
      check("visited", "訪問済み", s.visited) +
      check("use", "今回の場所に設定して天気を表示", !t.site || t.site === id) +
      "<small>天気表示時に座標をOpen-Meteoへ送信します。</small>",
    (f) => {
      Object.assign(s, {
        name: f.name,
        lat: +f.lat,
        lng: +f.lng,
        visited: !!f.visited,
      });
      if (!id) data.sites.push(s);
      center = [s.lat, s.lng];
      zoom = 14;
      if (f.use) return () => useSite(s.id);
    },
  );
}
function layout() {
  return (
    head("サイト配置", btn("区画を編集", "siteSize()", "blue")) +
    `<div class="row"><b>${esc(t.plan.name || "区画")}　${t.plan.w} × ${t.plan.h} m</b><small>自動保存</small></div><section class="card"><svg id="plan"></svg><div id="alert" class="warn"></div></section><div id="controls"></div>` +
    btn(icon("plus") + "ギア・車を追加", "objectForm()", "primary wide") +
    '<p class="muted" style="margin-top:12px">ドラッグで移動。点線はペグ用の余白です。初期寸法は例です。長方形の区画外へのはみ出しのみ判定します。</p>'
  );
}
const dim = (n, l, v) =>
  field(n, l + "（m）", v, "number", "step=0.01 min=0.1 max=100 required");
function siteSize() {
  let p = t.plan;
  form(
    "区画を編集",
    field("name", "サイト番号", p.name) +
      dim("w", "幅", p.w) +
      dim("h", "奥行き", p.h),
    (f) => {
      Object.assign(p, { w: +f.w, h: +f.h, name: f.name });
      p.objects.forEach((o) => {
        o.x = Math.min(o.x, p.w);
        o.y = Math.min(o.y, p.h);
      });
    },
  );
}
function chosen() {
  return t.plan.objects.find((o) => o.id === selected);
}
function objectForm(edit = false) {
  let p = t.plan,
    o = edit
      ? chosen()
      : {
          id: uid(),
          x: p.w / 2,
          y: p.h / 2,
          w: 4,
          h: 4,
          margin: 0.6,
          name: "テント",
        };
  form(
    edit ? "寸法を編集" : "配置を追加",
    (edit
      ? ""
      : sel(
          "preset",
          "サイズ例",
          [
            ["テント", "テント"],
            ["車", "車"],
            ["テーブル", "テーブル"],
            ["チェア", "チェア"],
            ...data.gear.map((g) => [g.name, g.name]),
          ],
          o.name,
        )) +
      field("name", "表示名", o.name, "text", "required") +
      dim("w", "幅", o.w) +
      dim("h", "奥行き", o.h) +
      field(
        "margin",
        "周囲の余白（m）",
        o.margin,
        "number",
        "min=0 step=0.01 max=10 required",
      ),
    (f) => {
      Object.assign(o, { w: +f.w, h: +f.h, name: f.name, margin: +f.margin });
      if (!edit) p.objects.push(o);
      selected = o.id;
    },
  );
  if (!edit)
    $("[name=preset]").onchange = (e) => {
      let f = $("form").elements,
        n = e.target.value;
      f.namedItem("name").value = n;
      [f.w.value, f.h.value, f.margin.value] = {
        車: [1.8, 4.5, 0],
        テーブル: [1, 0.6, 0],
        チェア: [0.6, 0.6, 0],
        テント: [4, 4, 0.6],
      }[n] || [1, 1, 0];
    };
}
function changeObject(action) {
  let o = chosen();
  if (action === 1) [o.w, o.h] = [o.h, o.w];
  else t.plan.objects = t.plan.objects.filter((a) => a !== o);
  save();
  draw();
}
function draw() {
  let p = t.plan,
    svg = $("#plan"),
    scale = 300 / Math.max(p.w, p.h),
    W = p.w * scale,
    H = p.h * scale,
    bad = [];
  svg.setAttribute("viewBox", "-12 -12 " + (W + 24) + " " + (H + 24));
  svg.style.height = H + 24 + "px";
  let html = `<defs><pattern id="grid" width="${scale}" height="${scale}" patternUnits="userSpaceOnUse"><path d="M0 ${scale}V0H${scale}" fill="none" stroke="var(--line)" stroke-width="1.5"/></pattern></defs><rect width="${W}" height="${H}" fill="url(#grid)" stroke="var(--blue)" stroke-width="2"/>`;
  for (let o of p.objects) {
    let x = o.x * scale,
      y = o.y * scale,
      w = o.w * scale,
      h = o.h * scale,
      m = o.margin * scale,
      a = w / 2 + m,
      b = h / 2 + m,
      out =
        x < a - 0.001 ||
        y < b - 0.001 ||
        x + a > W + 0.001 ||
        y + b > H + 0.001;
    if (out) bad.push(o.name);
    html += `<g transform="translate(${x},${y})" stroke="${out ? "#ec8600" : "var(--blue)"}" data-id="${o.id}"><rect x="${-a}" y="${-b}" width="${2 * a}" height="${2 * b}" stroke-dasharray="4 3" fill="none"/><rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="3" fill="${o.id === selected ? "#b6d3ff" : "#e4efff"}" stroke-width="${o.id === selected ? 2 : 1}"/><text text-anchor="middle" y="4" stroke="none" fill="#102344" font-size="11">${esc(o.name)}</text></g>`;
  }
  svg.innerHTML = html;
  $("#alert").textContent = bad.length
    ? "区画外（余白含む） " + bad.join("、")
    : p.objects.length
      ? ""
      : "下のボタンから配置を追加";
  let o = chosen();
  $("#controls").innerHTML =
    (o
      ? "<b>" +
        esc(o.name) +
        "　" +
        o.w +
        " × " +
        o.h +
        ' m</b><div class="row">' +
        btn("90°回転", "changeObject(1)", "blue") +
        btn("寸法", "objectForm(true)", "blue") +
        btn("削除", "changeObject(0)", "warn") +
        "</div>"
      : "") +
    '<div class="flex wrap">' +
    p.objects
      .map((i) => btn(esc(i.name), "selected='" + i.id + "';draw()'", "soft"))
      .join("") +
    "</div><br>";
  svg.onpointerdown = (e) => {
    let id = e.target.closest("g")?.dataset.id;
    if (!id) return;
    selected = id;
    let obj = chosen(),
      startX = obj.x,
      startY = obj.y,
      k = svg.getScreenCTM().a * scale;
    svg.setPointerCapture(e.pointerId);
    svg.onpointermove = (v) => {
      obj.x = Math.max(0, Math.min(p.w, startX + (v.clientX - e.clientX) / k));
      obj.y = Math.max(0, Math.min(p.h, startY + (v.clientY - e.clientY) / k));
      draw();
    };
    svg.onlostpointercapture = () => {
      svg.onpointermove = null;
      save();
    };
    draw();
  };
}
function logs() {
  return (
    head("記録", btn("＋ 予定", "tripForm(true)", "blue")) +
    `<div class="card"><h2>${esc(t.name || "今回のキャンプ")}</h2><small>${dates(t)}</small>${t.photos.map((src) => '<img class="photo" src="' + src + '">').join("")}<p class="blue">${"★".repeat(t.rating || 0)}</p><p style="white-space:pre-wrap">${esc(t.memo)}</p><div class="grid">${btn("記録を編集", "logForm()", "soft") + btn("費用 " + yen(total()), "go(6)", "soft")}</div></div><h2>予定・訪問履歴</h2>` +
    data.trips
      .map((a) =>
        btn(
          '<div class="grow">' +
            esc(a.name || "未設定") +
            "<br><small>" +
            dates(a) +
            "</small></div>" +
            (a.logged ? "記録済み" : "予定") +
            icon("chevron-right"),
          "switchTrip('" + a.id + "')",
          "card row wide",
        ),
      )
      .join("")
  );
}
function logForm() {
  form(
    "キャンプ記録",
    sel(
      "rating",
      "満足度",
      [1, 2, 3, 4, 5].map((n) => [n, "★".repeat(n)]),
      t.rating || 5,
    ) +
      note("memo", "感想・次回へのメモ", t.memo) +
      field("photos", "写真を追加", "", "file", 'multiple accept="image/*"') +
      (t.photos.length ? check("clear", "以前の写真を消す", false) : ""),
    async (f) => {
      let photos = f.clear ? [] : [...t.photos];
      for (let file of $("[name=photos]").files)
        photos.push(await picture(file));
      Object.assign(t, {
        photos,
        memo: f.memo,
        rating: +f.rating,
        logged: true,
      });
      if (site) site.visited = true;
    },
  );
}
const total = () => t.costs.reduce((s, c) => s + c.amount, 0);
function costs() {
  let sum = total(),
    n = t.people,
    r = sum % n,
    j = 0,
    colors = ["#1457ef", "#16a8be", "#8355da", "#ed9630", "#8391aa"],
    cats = ["サイト代", "交通費", "食費", "薪・燃料", "その他"],
    parts = cats.map((k, i) => {
      let val = t.costs
          .filter((c) => c.cat === k)
          .reduce((s, c) => s + c.amount, 0),
        start = j;
      j += sum ? (val / sum) * 100 : 0;
      return {
        k,
        val,
        color: colors[i],
        stop: colors[i] + " " + start + "% " + j + "%",
      };
    });
  return (
    head("費用", ib("plus", "expense()", "支出を追加"), true) +
    `<section class="card"><div class="row"><div><small>今回の合計</small><div class="num">${yen(sum)}</div></div><div class="ring" style="background:${sum ? "conic-gradient(" + parts.map((a) => a.stop).join(",") + ")" : "var(--line)"}"><b>${n}人</b></div></div>${parts
      .filter((a) => a.val)
      .map(
        (a) =>
          '<div class="row"><span><span style="color:' +
          a.color +
          '">●</span> ' +
          a.k +
          "</span>" +
          yen(a.val) +
          "</div>",
      )
      .join(
        "",
      )}<div class="row item"><b>均等割り</b>${btn(n + "人で計算", "split()", "blue")}</div>${r ? r + "人 × " + yen(Math.ceil(sum / n)) + " ＋ " + (n - r) + "人 × " + yen(Math.floor(sum / n)) : yen(sum / n) + " / 人"}</section>` +
    btn("＋ 支出を追加", "expense()", "primary wide") +
    t.costs
      .map((a, i) =>
        btn(
          "<div>" +
            esc(a.name || a.cat) +
            "<br><small>" +
            a.cat +
            "</small></div>" +
            yen(a.amount),
          "expense(" + i + ")",
          "card wide row",
        ),
      )
      .join("")
  );
}
function split() {
  form(
    "割り勘",
    field("n", "人数", t.people, "number", "min=1 max=100 required"),
    (f) => {
      t.people = +f.n;
    },
  );
}
function expense(i) {
  let a = t.costs[i] || {};
  form(
    "支出",
    sel(
      "cat",
      "分類",
      ["サイト代", "交通費", "食費", "薪・燃料", "その他"].map((x) => [x, x]),
      a.cat,
    ) +
      field("name", "内容", a.name) +
      field(
        "amount",
        "金額（円）",
        a.amount,
        "number",
        "min=1 max=99999999 required",
      ) +
      (i != null
        ? btn(
            "削除",
            "t.costs.splice(" + i + ",1);save();modal.close();render()",
            "warn",
          )
        : ""),
    (f) => {
      Object.assign(a, { ...f, amount: +f.amount });
      if (i == null) t.costs.push(a);
    },
  );
}
function settings() {
  modal.innerHTML =
    head("設定", ib("x", "modal.close()", "閉じる")) +
    "<p>データはこのブラウザ内に保存されます。写真は縮小保存します。サイトデータの消去で記録も消えます。</p>" +
    btn("バックアップを書き出す", "backup()", "wide soft") +
    "<small>地図 © OpenStreetMap contributors · 地名検索 国土地理院 · 気象 Open-Meteo<br>CAMP LOG 1.1</small>";
  icons();
  modal.showModal();
}
function backup() {
  let a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(data)], { type: "application/json" }),
  );
  a.download = "camp-log.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
if (location.protocol !== "file:" && "serviceWorker" in navigator)
  navigator.serviceWorker.register("sw.js");

async function readKit(file) {
  if (!file?.size || file.size > 1000000)
    throw Error("ギアのJSONファイルを選択してください");
  try {
    const list = JSON.parse(await file.text());
    if (!Array.isArray(list) || !list.length || list.length > 1000)
      throw Error();
    const names = new Set();
    return list.map((row) => {
      const { name, cat, box, fixed, take } = row;
      if (
        ![name, cat, box].every(
          (x) => typeof x === "string" && x.trim() && x.length <= 200,
        ) ||
        typeof fixed !== "boolean" ||
        typeof take !== "boolean" ||
        names.has(name)
      )
        throw Error();
      names.add(name);
      return { name, cat, box, fixed, take, kitId: "gear:" + name };
    });
  } catch {
    throw Error("形式を確認してください。名前の重複は取り込めません。");
  }
}
function importCode() {
  form(
    "ギアを取り込む",
    field(
      "gearfile",
      "ギア一覧（JSON）",
      "",
      "file",
      'required accept=".json,application/json"',
    ) + "<small>選んだファイルは端末内で処理します。</small>",
    async (f) => {
      const kit = await readKit(f.gearfile);
      return () => showKit(kit);
    },
    "内容を確認",
  );
}
function showKit(kit) {
  const fresh = init().gear;
  const samples = data.gear.filter(
    (g, i) =>
      fresh[i] &&
      g.name === fresh[i].name &&
      g.cat === fresh[i].cat &&
      g.box === "未分類" &&
      !g.fixed &&
      !g.photo &&
      !g.price &&
      !data.trips.some((a) => a.items[g.id]),
  );
  const pristine =
    samples.length === defaults.length &&
    data.gear.length === defaults.length &&
    data.trips.length === 1;
  const exists = (g) =>
    data.gear.some((a) => a.kitId === g.kitId || a.name === g.name);
  const pending = kit.filter((g) => !exists(g));
  if (!pending.length) {
    go(5);
    toast("登録済みです。現在の設定を保持しました");
    return;
  }
  const count = kit.filter((g) => g.take).length;
  form(
    "ギア " + kit.length + " 点",
    "<h2>" +
      esc(t.name || "今回のキャンプ") +
      "</h2><p>今回 " +
      count +
      " 点　積みっぱなし " +
      kit.filter((g) => g.fixed).length +
      ' 点</p><p class="muted">新規追加 ' +
      pending.length +
      " 点。同じギアの設定は保持します。</p>" +
      (samples.length
        ? check(
            "clean",
            "未使用の初期サンプル " + samples.length + " 点を除く",
            pristine,
          )
        : "") +
      "<details><summary>取り込み内容を確認</summary>" +
      kit
        .map(
          (g) =>
            '<p class="item">' +
            esc(g.name) +
            "<br><small>" +
            esc(g.cat) +
            " · " +
            esc(!g.take ? "今回は除外" : g.fixed ? "積みっぱなし" : g.box) +
            "</small></p>",
        )
        .join("") +
      "</details>",
    (f) => {
      if (!db) throw Error("端末への保存が無効です");
      if (f.clean) {
        data.gear = data.gear.filter((g) => !samples.includes(g));
        for (const g of samples)
          for (const a of data.trips) delete a.items[g.id];
      }
      for (const { take, ...item } of pending) {
        const g = { ...item, id: uid() };
        data.gear.push(g);
        if (take) t.items[g.id] = g.fixed;
      }
      return () => {
        only = false;
        go(1);
        toast(pending.length + " 点を追加しました");
      };
    },
    "この端末に追加",
  );
}
