"use strict";
{
/* ---------- 기본 도구 ---------- */
const TRIAL = false; // 시험판에서만 true: 예시 데이터를 넣는다
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const p2 = n => String(n).padStart(2, "0");
const ds = d => d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
const pd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const addD = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return ds(d); };
const today = () => ds(new Date());
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const WD = "일월화수목금토";
const COL = ["#2f66c4", "#0a7f80", "#4c7d1c", "#c8432f", "#8a3f8f", "#a8650a", "#b93a6d", "#55607f"];
const LS = {
  get(k) { try { return JSON.parse(localStorage.getItem("sucheop." + k)); } catch { return null; } },
  set(k, v) { try { v === null ? localStorage.removeItem("sucheop." + k) : localStorage.setItem("sucheop." + k, JSON.stringify(v)); } catch {} }
};

/* ---------- 저장소 (IndexedDB) ---------- */
let idb = null;
const openDB = () => new Promise(res => {
  try {
    const r = indexedDB.open("sucheop", 1);
    r.onupgradeneeded = () => { r.result.createObjectStore("items", { keyPath: "id" }); r.result.createObjectStore("kv"); };
    r.onsuccess = () => res(r.result);
    r.onerror = r.onblocked = () => res(null);
  } catch { res(null); }
});
const readAll = () => new Promise(res => {
  if (!idb) return res(LS.get("fallback") || []);
  const r = idb.transaction("items").objectStore("items").getAll();
  r.onsuccess = () => res(r.result); r.onerror = () => res([]);
});
const readKV = k => new Promise(res => {
  if (!idb) return res(LS.get("kv." + k));
  const r = idb.transaction("kv").objectStore("kv").get(k);
  r.onsuccess = () => res(r.result ?? null); r.onerror = () => res(null);
});
const writeKV = (k, v) => { if (!idb) return LS.set("kv." + k, v); try { idb.transaction("kv", "readwrite").objectStore("kv").put(v, k); } catch { saveFail(); } };
function write(list, gone = []) {
  if (!idb) { LS.set("fallback", [...items.values()]); return Promise.resolve(); }
  return new Promise(res => {
    try {
      const t = idb.transaction("items", "readwrite"), s = t.objectStore("items");
      list.forEach(i => s.put(i)); gone.forEach(id => s.delete(id));
      t.oncomplete = () => res(true); t.onerror = t.onabort = () => { saveFail(); res(false); };
    } catch { saveFail(); res(false); }
  });
}
const saveFail = () => toast("저장하지 못했습니다. 저장 공간을 확인하고 백업해 주세요");

/* ---------- 상태 ---------- */
const items = new Map();
let folders = [], cfg = { team: "E", shift: true, layout: "grid", backup: 0 }, sample = false;
const DEF = { tab: "home", ym: today().slice(0, 7), day: null, dkind: "todo", folder: "", when: "0", ed: null, caret: null, open: {}, sc: {} };
let ui = { ...DEF, ...(LS.get("ui") || {}) };
const keep = () => LS.set("ui", ui);
const live = i => !i.trash && !i.arch;
const all = f => [...items.values()].filter(f);
const fold = id => folders.find(f => f.id === id) || folders[0];
const label = i => i.title || (i.body || "").split("\n").find(x => x.trim()) || "(내용 없음)";
const mk = o => ({ id: uid(), kind: "note", title: "", body: "", folder: "f0", date: "", time: "", rep: "", done: 0, star: false, skin: 0, trash: 0, arch: false, created: Date.now(), updated: Date.now(), ...o });
function put(...list) { list.forEach(i => { i.updated = Date.now(); items.set(i.id, i); }); write(list); render(); }

/* ---------- 달력 정보: 공휴일, 음력, 교대근무 ---------- */
// 설날, 부처님오신날, 추석의 양력 날짜
const LUN = { 2024: ["02-10", "05-15", "09-17"], 2025: ["01-29", "05-05", "10-06"], 2026: ["02-17", "05-24", "09-25"], 2027: ["02-07", "05-13", "09-15"], 2028: ["01-27", "05-02", "10-03"], 2029: ["02-13", "05-20", "09-22"], 2030: ["02-03", "05-09", "09-12"], 2031: ["01-23", "05-28", "10-01"], 2032: ["02-11", "05-16", "09-19"], 2033: ["01-31", "05-06", "09-08"], 2034: ["02-19", "05-25", "09-27"], 2035: ["02-08", "05-15", "09-16"] };
const HC = {};
function hol(y) {
  if (HC[y]) return HC[y];
  const m = {}, add = (d, n) => (m[d] ??= []).push(n), L = LUN[y], sub = [];
  const one = (md, n, s) => { add(y + "-" + md, n); if (s) sub.push([[y + "-" + md], n]); };
  one("01-01", "새해"); one("03-01", "삼일절", 1); one("05-05", "어린이날", 1); one("06-06", "현충일");
  one("08-15", "광복절", 1); one("10-03", "개천절", 1); one("10-09", "한글날", 1); one("12-25", "성탄절", 1);
  if (y >= 2027) { one("05-01", "노동절", 1); one("07-17", "제헌절", 1); }
  if (L) {
    one(L[1], "부처님오신날", 1);
    for (const [md, n] of [[L[0], "설날"], [L[2], "추석"]]) {
      const c = y + "-" + md, g = [addD(c, -1), c, addD(c, 1)];
      add(g[0], n + " 연휴"); add(c, n); add(g[2], n + " 연휴"); sub.push([g, n]);
    }
  }
  sub.sort((a, b) => a[0][0] < b[0][0] ? -1 : 1);
  for (const [g] of sub) {
    const big = g.length > 1;
    const hit = g.some(d => { const w = pd(d).getDay(); return w === 0 || (!big && w === 6) || (w !== 6 && m[d].length > 1 && !m[d].used); });
    if (!hit) continue;
    g.forEach(d => { if (m[d].length > 1) m[d].used = true; });
    let d = addD(g[g.length - 1], 1);
    while (m[d] || pd(d).getDay() % 6 === 0) d = addD(d, 1);
    add(d, "대체공휴일");
  }
  return HC[y] = m;
}
const holOf = s => hol(+s.slice(0, 4))[s] || [];
let LF = null; try { LF = new Intl.DateTimeFormat("ko-KR-u-ca-dangi", { month: "numeric", day: "numeric" }); } catch {}
const LC = {};
function lunar(s) {
  if (!LF) return "";
  if (LC[s] != null) return LC[s];
  try { const d = pd(s); d.setHours(12); const p = LF.formatToParts(d), g = t => p.find(x => x.type === t).value.replace("월", ""); return LC[s] = g("month") + "." + g("day"); } catch { return LC[s] = ""; }
}
// 5조 2교대, 5일 주기. 2026-10-01에 A파트가 D로 시작
function shift(s) {
  if (!cfg.shift) return "";
  const n = Math.round((Date.UTC(...s.split("-").map((x, i) => i === 1 ? x - 1 : +x)) - Date.UTC(2026, 9, 1)) / 864e5) - "ABCDE".indexOf(cfg.team);
  return ["D", "N", "휴", "휴", "휴"][((n % 5) + 5) % 5];
}
const byDate = () => { const m = {}; for (const i of items.values()) if (i.date && live(i)) (m[i.date] ??= []).push(i); for (const k in m) m[k].sort(ord); return m; };
const ord = (a, b) => !!a.done - !!b.done || (a.time || "99") .localeCompare(b.time || "99") || a.created - b.created;
const dlab = s => { const d = pd(s), y = s.slice(0, 4) === today().slice(0, 4) ? "" : d.getFullYear() + "년 "; return y + (d.getMonth() + 1) + "월 " + d.getDate() + "일 " + WD[d.getDay()]; };

/* ---------- 그리기 ---------- */
const CK = '<svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>';
const col = i => `--c:${fold(i.folder).color}`;
function card(i) {
  const box = i.kind === "todo" ? `<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="4"/>${i.done ? '<path d="M7 12l4 4 6-8"/>' : ""}</svg>` : "";
  const star = i.star ? '<svg class="st" viewBox="0 0 24 24"><path d="M6 2h12v19l-6-5-6 5z"/></svg>' : "";
  return `<button class="card s${i.skin | 0} ${i.done ? "done" : ""}" data-id="${esc(i.id)}">${star}${i.title || box ? `<b>${box}${esc(i.title || label(i))}</b>` : ""}${i.title || !box ? `<p>${esc((i.body || "").slice(0, 220))}</p>` : ""}</button>`;
}
function row(i, showDate) {
  const late = i.kind === "todo" && !i.done && i.date && i.date < today();
  const sub = [showDate && i.date ? dlab(i.date) : "", i.time, i.rep ? { d: "매일", w: "매주", m: "매월", y: "매년" }[i.rep] : "", i.title && i.body ? i.body.replace(/\s+/g, " ").slice(0, 60) : ""].filter(Boolean).join(" · ");
  const lead = i.kind === "todo" ? `<button class="ck ${i.done ? "on" : ""}" data-ck="${esc(i.id)}" aria-label="완료 표시"><i>${CK}</i></button>` : '<span class="ck dot"><i></i></span>';
  return `<div class="row ${i.done ? "done" : ""} ${late ? "late" : ""}" style="${col(i)}">${lead}<button class="rt" data-id="${esc(i.id)}">${esc(label(i))}${sub ? `<small>${esc(sub)}</small>` : ""}</button></div>`;
}
const lim = {}; // 목록별 표시 개수 (수천 개도 끊김 없이)
function paged(key, list, fn, step) {
  const n = lim[key] || step;
  return list.slice(0, n).map(fn).join("") + (list.length > n ? `<button class="more" data-more="${key}" data-step="${step}" style="grid-column:1/-1">더 보기 (${list.length - n}개 남음)</button>` : "");
}
const V = {
  home() {
    const t = today(), d = pd(t), td = all(i => live(i) && i.kind === "todo" && !i.done && i.date === t).length, s = shift(t);
    $("h-date").textContent = `${d.getMonth() + 1}월 ${d.getDate()}일 ${WD[d.getDay()]}`;
    $("h-info").innerHTML = `${lunar(t) ? "음력 " + lunar(t) + "<br>" : ""}${s ? `${cfg.team}파트 <em>${{ D: "주간", N: "야간", 휴: "휴무" }[s]}</em><br>` : ""}오늘 할일 <em>${td}개</em>`;
    const n = items.size, old = Date.now() - (cfg.backup || 0) > 7 * 864e5;
    $("h-note").innerHTML = sample ? '<div class="note"><p>예시 데이터가 들어 있습니다</p><button data-a="clearsample">지우고 시작</button></div>'
      : n > 4 && old ? `<div class="note"><p>${cfg.backup ? "마지막 백업 후 일주일이 지났습니다" : "아직 백업한 적이 없습니다"}</p><button data-a="backup">백업</button></div>` : "";
    const r = all(live).sort((a, b) => b.updated - a.updated).slice(0, 12);
    $("h-rec").innerHTML = r.map(card).join("") || '<span style="padding:6px 4px;color:#d5daf2">첫 메모를 적어 보세요</span>';
    const cnt = {}; for (const i of items.values()) if (live(i)) cnt[i.folder] = (cnt[i.folder] || 0) + 1;
    $("h-fold").innerHTML = folders.map((f, k) => `<button class="f" data-f="${esc(f.id)}" style="--c:${esc(f.color)}"><i style="left:${(k % 4) * 25 + 1}%"></i><span><u>${esc(f.name)}</u><small>${cnt[f.id] || 0}</small></span></button>`).join("");
  },
  notes() {
    const L = all(i => live(i) && (ui.folder === "" || (ui.folder === "*" ? i.star : i.folder === ui.folder))).sort((a, b) => b.created - a.created);
    $("n-folder").innerHTML = `<option value="">전체 노트</option><option value="*">북마크</option>` + folders.map(f => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join("");
    $("n-folder").value = ui.folder;
    $("s-notes").innerHTML = L.length ? `<div class="${cfg.layout}">${paged("n" + ui.folder, L, card, 60)}</div>` : '<div class="empty"><b>비어 있습니다</b>위에 적거나 + 버튼을 누르세요</div>';
  },
  todo() {
    document.querySelectorAll("#t-when button").forEach(b => b.classList.toggle("on", b.dataset.w === ui.when));
    const t = today(), T = all(i => live(i) && i.kind === "todo"), o = T.filter(i => !i.done), by = (a, b) => (a.date + (a.time || "99")).localeCompare(b.date + (b.time || "99")) || a.created - b.created;
    const G = [["late", "지난 할일", o.filter(i => i.date && i.date < t).sort((a, b) => by(b, a))], ["now", "오늘", o.filter(i => i.date === t).sort(by)], ["next", "앞으로", o.filter(i => i.date > t).sort(by)], ["none", "날짜 없음", o.filter(i => !i.date).sort((a, b) => b.created - a.created)], ["done", "완료", T.filter(i => i.done).sort((a, b) => b.done - a.done)]];
    $("s-todo").innerHTML = G.filter(g => g[2].length || g[0] === "now").map(([k, n, L]) => {
      const op = ui.open[k] ?? k !== "done";
      return `<div class="gh ${k}"><button data-g="${k}" style="flex:1;text-align:left;height:32px" aria-expanded="${op}">${n} <small>${L.length}</small></button>${k === "late" && L.length ? '<button class="lk" data-a="archlate">모두 보관</button>' : ""}<button class="lk" data-g="${k}">${op ? "접기" : "펼치기"}</button></div>` + (op ? paged("t" + k, L, i => row(i, k !== "now"), 40) || '<p style="margin:4px 16px;color:var(--sub)">오늘 할일이 없습니다</p>' : "");
    }).join("");
  },
  cal() {
    const [y, m] = ui.ym.split("-").map(Number), first = new Date(y, m - 1, 1), st = addD(ds(first), -first.getDay());
    const wk = Math.ceil((first.getDay() + new Date(y, m, 0).getDate()) / 7), t = today(), B = byDate();
    $("c-title").textContent = `${y}년 ${m}월`; $("c-pick").value = ui.ym;
    const g = $("cal"), big = matchMedia("(min-width:428px) and (max-width:480px) and (orientation:portrait)").matches, fit = Math.max(1, Math.floor((g.clientHeight / wk - (big ? 30 : 27)) / (big ? 22 : 19)));
    let h = "";
    for (let k = 0; k < wk * 7; k++) {
      const s = addD(st, k), w = k % 7, H = holOf(s), L = B[s] || [], sf = shift(s), room = w === 0 ? fit - 1 : fit;
      const P = H.map(n => `<div class="p h">${n}</div>`).concat(L.map(i => `<div class="p ${i.done ? "x" : ""}" style="${col(i)}">${i.kind === "todo" ? "<u></u>" : ""}${esc(label(i).slice(0, 14))}</div>`));
      const cut = P.length > room ? P.slice(0, Math.max(0, room - 1)).concat(`<div class="p m">+${P.length - Math.max(0, room - 1)}</div>`) : P;
      h += `<button class="d ${["sun", "", "", "", "", "", "sat"][w]} ${H.length ? "hol" : ""} ${s.slice(0, 7) !== ui.ym ? "off" : ""} ${s === t ? "now" : ""} ${s === ui.day ? "sel" : ""}" data-d="${s}" aria-label="${dlab(s)}, ${L.length}개"><header><b>${+s.slice(8)}</b>${sf === "D" || sf === "N" ? `<span class="sh sh${sf}">${sf}</span>` : ""}</header>${cut.join("")}${w === 0 ? `<span class="lu">${lunar(s)}</span>` : ""}</button>`;
    }
    g.innerHTML = h;
  }
};
function drawDay() {
  $("day").hidden = !ui.day; if (!ui.day) return;
  const s = ui.day, H = holOf(s), sf = shift(s), L = all(i => live(i) && i.date === s).sort(ord);
  $("d-title").innerHTML = `${dlab(s)}<small>${[lunar(s) && "음력 " + lunar(s), sf && cfg.team + "파트 " + { D: "주간", N: "야간", 휴: "휴무" }[sf], ...H].filter(Boolean).join(" · ")}</small>`;
  document.querySelectorAll("#d-kind button").forEach(b => b.classList.toggle("on", b.dataset.k === ui.dkind));
  $("q-day").placeholder = ui.dkind === "todo" ? "이날 할일 입력" : "이날 메모 입력";
  $("s-day").innerHTML = L.length ? L.map(i => row(i)).join("") : '<div class="empty">적어 둔 것이 없습니다</div>';
}
function render() {
  for (const k in V) $("v-" + k).hidden = k !== ui.tab;
  document.querySelectorAll("nav [data-tab]").forEach(b => { b.classList.toggle("on", b.dataset.tab === ui.tab); });
  const n = all(i => live(i) && i.kind === "todo" && !i.done && i.date && i.date <= today()).length;
  $("bdg").hidden = !n; $("bdg").textContent = n > 999 ? "999+" : n;
  V[ui.tab](); drawDay(); if (!$("find").hidden) drawFind(); keep();
}
function go(tab) { ui.tab = tab; ui.day = null; render(); const s = $("s-" + tab); if (s) s.scrollTop = ui.sc[tab] || 0; }

/* ---------- 편집기 ---------- */
let cur = null, edT = 0;
function openEd(i, isNew) {
  $("e-folder").innerHTML = folders.map(f => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join("");
  cur = i; ui.ed = i.id; keep();
  $("e-title").value = i.title; $("e-body").value = i.body; $("e-date").value = i.date; $("e-time").value = i.time; $("e-rep").value = i.rep; $("e-saved").textContent = "";
  $("ed").hidden = false; paintEd(); fitVV();
  if (isNew) (i.kind === "todo" ? $("e-title") : $("e-body")).focus();
}
function paintEd() {
  const i = cur, t = i.kind === "todo";
  $("e-folder").value = fold(i.folder).id; $("ed").style.setProperty("--c", fold(i.folder).color);
  document.querySelectorAll("#e-kind button").forEach(b => b.classList.toggle("on", b.dataset.k === i.kind));
  $("e-ck").hidden = !t; $("e-ck").classList.toggle("on", !!i.done); $("e-replab").hidden = !t; metaMark();
  $("e-title").placeholder = t ? "할일" : "제목 (없어도 됩니다)"; $("e-body").placeholder = t ? "상세 내용" : "내용";
  $("e-paper").className = "s" + (i.skin | 0); $("e-star").classList.toggle("on", i.star);
}
const metaMark = () => { $("e-datelab").classList.toggle("has", !!$("e-date").value); $("e-timelab").classList.toggle("has", !!$("e-time").value); };
const blank = i => !i.title.trim() && !i.body.trim();
function edit(ch, now) { // 글자마다: 임시본은 즉시, 본 저장은 0.25초 뒤
  if (!cur) return;
  Object.assign(cur, ch, { updated: Date.now() }); items.set(cur.id, cur); LS.set("draft", cur);
  clearTimeout(edT); $("e-saved").textContent = ""; edT = setTimeout(flush, now ? 0 : 250);
}
async function flush() {
  clearTimeout(edT); edT = 0; if (!cur || !items.has(cur.id)) return;
  const c = cur, u = c.updated, ok = await write([c]);
  if (ok !== false) { const d = LS.get("draft"); if (d && d.id === c.id && d.updated === u) LS.set("draft", null); if (cur === c) $("e-saved").textContent = "저장됨"; }
}
function closeEd() {
  if (!cur) return;
  const i = cur; document.activeElement?.blur?.();
  if (blank(i)) { items.delete(i.id); write([], [i.id]); clearTimeout(edT); LS.set("draft", null); } else if (edT) flush();
  cur = null; ui.ed = null; ui.caret = null; $("ed").hidden = true; render();
}
function compose(kind, o) { openEd(mk({ kind, folder: kind === "todo" ? "f1" : "f0", date: today(), ...o }), true); }
function fitVV() { const v = window.visualViewport, e = $("ed"); if (e.hidden || !v || v.scale > 1.01) return; const kb = innerHeight - v.height > 120; e.style.height = kb ? v.height + "px" : ""; e.style.top = kb ? v.offsetTop + "px" : ""; }
// 커서 아래로 한 줄 넘게 비워 둔다. 본문과 같은 모양의 숨은 상자로 커서 높이를 잰다
let mir = null, folT = 0;
function follow() { cancelAnimationFrame(folT); folT = requestAnimationFrame(() => {
  const b = $("e-body"); if (document.activeElement !== b || b.selectionStart !== b.selectionEnd) return;
  if (!mir) { mir = document.createElement("div"); mir.setAttribute("aria-hidden", "true"); $("app").append(mir); }
  const s = getComputedStyle(b), lh = parseFloat(s.lineHeight) || 28;
  mir.style.cssText = `position:absolute;visibility:hidden;pointer-events:none;left:0;top:0;height:0;overflow:hidden;box-sizing:border-box;white-space:pre-wrap;overflow-wrap:break-word;width:${b.clientWidth}px;padding:${s.paddingTop} ${s.paddingRight} 0 ${s.paddingLeft};font:${s.font};letter-spacing:${s.letterSpacing};word-break:${s.wordBreak}`;
  mir.textContent = b.value.slice(0, b.selectionStart); const mk = document.createElement("span"); mk.textContent = "\u200b"; mir.append(mk);
  const y = mk.offsetTop, low = y + lh * 2.6 - b.clientHeight;
  if (b.scrollTop < low) b.scrollTop = low; else if (b.scrollTop > y - 4) b.scrollTop = Math.max(0, y - lh);
}); }
window.visualViewport?.addEventListener("resize", () => { fitVV(); follow(); });
window.visualViewport?.addEventListener("scroll", fitVV);

/* ---------- 할일 완료, 반복, 삭제 ---------- */
function nextDate(s, r) {
  const d = pd(s), day = d.getDate();
  if (r === "d") return addD(s, 1); if (r === "w") return addD(s, 7);
  const y = d.getFullYear() + (r === "y"), m = d.getMonth() + (r === "m"), last = new Date(y, m + 1, 0).getDate();
  return ds(new Date(y, m, Math.min(day, last)));
}
function tick(id) {
  const i = items.get(id); if (!i) return;
  if (i.done) { i.done = 0; put(i); return; }
  const rep = i.rep; let nx = null;
  i.done = Date.now();
  if (rep) { nx = mk({ ...i, id: uid(), done: 0, date: nextDate(i.date || today(), rep), created: Date.now() }); i.rep = ""; }
  put(...[i, nx].filter(Boolean));
  toast(nx ? `완료. 다음은 ${dlab(nx.date)}` : "완료했습니다", () => { i.done = 0; i.rep = rep; if (nx) { items.delete(nx.id); write([], [nx.id]); } put(i); if (cur === i) paintEd(); });
}
let undo = null, toT = 0;
function toast(msg, fn) { undo = fn || null; $("toast").firstElementChild.textContent = msg; $("toast").lastElementChild.hidden = !fn; $("toast").hidden = false; clearTimeout(toT); toT = setTimeout(() => $("toast").hidden = true, fn ? 5000 : 3200); }

/* ---------- 검색, 보관함, 휴지통 ---------- */
let fm = "q";
function openFind(m) { fm = m; $("find").hidden = false; $("f-q").hidden = m !== "q"; $("f-t").hidden = m === "q"; $("f-t").textContent = m === "arch" ? "보관함" : "휴지통"; if (m === "q") { $("f-q").value = ""; $("f-q").focus(); } lim.find = 0; drawFind(); }
function drawFind() {
  const q = $("f-q").value.trim().toLowerCase();
  const L = fm === "q" ? (q ? all(i => !i.trash && (i.title + "\n" + i.body).toLowerCase().includes(q)) : []) : all(i => fm === "arch" ? i.arch && !i.trash : i.trash);
  L.sort((a, b) => b.updated - a.updated);
  $("s-find").innerHTML = (fm === "trash" && L.length ? '<div class="set"><button data-a="emptytrash" style="color:var(--red);font-weight:600">휴지통 비우기</button></div>' : "")
    + (fm === "q" ? (q ? `<div class="gh"><small>${L.length}개 찾음</small></div>` : "") + paged("find", L, i => row(i, true), 50)
      : paged("find", L, i => `<div class="row" style="${col(i)}"><span class="ck dot"><i></i></span><span class="rt">${esc(label(i))}${i.date ? `<small style="color:var(--sub)">${esc(dlab(i.date))}</small>` : ""}</span><button class="send" data-back="${esc(i.id)}" style="background:var(--soft);color:var(--ink);margin-right:12px">복원</button></div>`, 50))
    + (L.length || (fm === "q" && !q) ? "" : `<div class="empty">${fm === "q" ? "찾는 내용이 없습니다" : "비어 있습니다"}</div>`);
}

/* ---------- 팝업: 설정, 폴더, 확인 ---------- */
let popFn = null;
const pop = h => { $("toast").hidden = true; $("popb").innerHTML = h; $("pop").hidden = false; };
const closePop = () => { $("pop").hidden = true; popFn = null; };
const head = t => `<div class="sh1"><h2>${t}</h2><button class="ib" data-a="closepop" aria-label="닫기"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`;
function ask(t, msg, yes, fn) { pop(`${head(esc(t))}<div class="set"><p style="margin:4px 0">${esc(msg)}</p><div class="two"><button data-a="closepop">취소</button><button class="bad" data-a="popyes">${esc(yes)}</button></div></div>`); popFn = fn; }
function settings() {
  const n = f => all(f).length, b = cfg.backup ? dlab(ds(new Date(cfg.backup))) : "아직 없음";
  pop(`${head("설정")}<div class="set">
<button data-a="backup"><span>백업 파일 저장<small>마지막 백업: ${b}</small></span></button>
<button data-a="restore"><span>백업 파일 불러오기<small>지금 내용은 그대로 두고 합칩니다</small></span></button>
<label><span>달력에 근무 표시<small>5조 2교대 D · N · 휴 · 휴 · 휴</small></span><select id="set-team"><option value="">끄기</option>${[..."ABCDE"].map(t => `<option value="${t}">${t}파트</option>`).join("")}</select></label>
<button data-a="folders"><span>폴더 관리</span></button>
<button data-a="arch"><span>보관함</span>${n(i => i.arch && !i.trash)}</button>
<button data-a="trash" style="border:0"><span>휴지통</span>${n(i => i.trash)}</button></div>`);
  $("set-team").value = cfg.shift ? cfg.team : "";
}
function folderList() { pop(`${head("폴더 관리")}<div class="set">${folders.map(f => `<button data-ef="${esc(f.id)}"><i style="width:18px;height:18px;border-radius:5px;background:${esc(f.color)}"></i><span>${esc(f.name)}</span></button>`).join("")}<div class="two"><button class="go" data-a="newfolder">폴더 추가</button></div></div>`); }
let ef = null;
function folderEd(f) {
  ef = f ? { ...f } : { id: "", name: "", color: COL[folders.length % COL.length] };
  const fixed = ef.id === "f0" || ef.id === "f1", k = folders.findIndex(x => x.id === ef.id);
  pop(`${head(f ? "폴더 편집" : "새 폴더")}<div class="set"><input class="fi" id="ef-n" placeholder="폴더 이름" value="${esc(ef.name)}" autocomplete="off"><div class="pal">${COL.map(c => `<button data-c="${c}" style="--c:${c}" class="${c === ef.color ? "on" : ""}" aria-label="색 ${c}"></button>`).join("")}</div><div class="two">${f && k > 0 ? '<button data-a="fup">위로</button>' : ""}${f && !fixed ? '<button class="bad" data-a="fdel">삭제</button>' : ""}<button class="go" data-a="fsave">저장</button></div></div>`);
  if (!f) $("ef-n").focus();
}
const saveF = () => writeKV("folders", folders), saveC = () => writeKV("cfg", cfg);

/* ---------- 백업 ---------- */
const dl = window.claude?.use ? window.claude.use("downloads").catch(() => null) : null;
async function backup() {
  if (cur) await flush();
  const text = JSON.stringify({ app: "sucheop", v: 1, saved: new Date().toISOString(), folders, cfg: { team: cfg.team, shift: cfg.shift }, items: [...items.values()] });
  const base = `내수첩-백업-${today()}`, ok = () => { cfg.backup = Date.now(); saveC(); closePop(); render(); toast("백업 파일을 저장했습니다"); };
  try {
    if (dl) { const d = await dl; if (!d) return toast("여기서는 파일을 저장할 수 없습니다"); await d.save({ filename: base + ".json", data: text }); return ok(); }
    for (const [n, t] of [[".json", "application/json"], [".txt", "text/plain"]]) {
      const f = new File([text], base + n, { type: t });
      if (navigator.canShare?.({ files: [f] })) { await navigator.share({ files: [f] }); return ok(); }
    }
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "application/json" })); a.download = base + ".json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); ok();
  } catch (e) { toast(e?.name === "AbortError" ? "백업을 취소했습니다" : "백업하지 못했습니다"); }
}
async function restore(file) {
  let j; try { j = JSON.parse(await file.text()); if (j.app !== "sucheop" || !Array.isArray(j.items)) throw 0; } catch { return toast("내 수첩 백업 파일이 아닙니다"); }
  const T = { title: "string", body: "string", folder: "string", date: "string", time: "string", rep: "string", done: "number", star: "boolean", skin: "number", trash: "number", arch: "boolean", created: "number", updated: "number" };
  const L = []; let same = 0;
  for (const r of j.items) {
    if (!r || typeof r.id !== "string") continue;
    const i = mk({ id: r.id, kind: r.kind === "todo" ? "todo" : "note" }); for (const k in T) if (typeof r[k] === T[k]) i[k] = r[k];
    if (i.date && !/^\d{4}-\d\d-\d\d$/.test(i.date)) i.date = "";
    const o = items.get(i.id); if (o && o.updated >= i.updated) { same++; continue; } L.push(i);
  }
  if (sample) clearSample();
  for (const f of j.folders || []) if (f && typeof f.id === "string" && typeof f.name === "string" && !folders.some(x => x.id === f.id)) folders.push({ id: f.id, name: f.name, color: COL.includes(f.color) ? f.color : COL[0] });
  L.forEach(i => items.set(i.id, i)); await write(L); saveF(); closePop(); render();
  toast(`${L.length}개를 불러왔습니다${same ? ` (이미 있는 ${same}개 제외)` : ""}`);
}

/* ---------- 조작 ---------- */
const A = {
  settings, backup, folders: folderList, closepop: closePop, closeed: closeEd,
  search: () => openFind("q"), arch: () => { closePop(); openFind("arch"); }, trash: () => { closePop(); openFind("trash"); },
  closefind() { $("find").hidden = true; render(); },
  restore: () => $("file").click(),
  popyes() { const f = popFn; closePop(); f?.(); },
  undo() { const f = undo; $("toast").hidden = true; f?.(); },
  layout() { cfg.layout = cfg.layout === "grid" ? "list" : "grid"; saveC(); render(); },
  prev: () => month(-1), next: () => month(1), today() { ui.ym = today().slice(0, 7); render(); },
  dprev: () => dayMove(-1), dnext: () => dayMove(1), closeday() { document.activeElement?.blur?.(); ui.day = null; render(); },
  plus() {
    if (ui.tab === "cal") { ui.day = ui.ym === today().slice(0, 7) ? today() : ui.ym + "-01"; render(); $("q-day").focus(); }
    else if (ui.tab === "todo") compose("todo", { date: whenDate() });
    else compose("note", ui.tab === "notes" && folders.some(f => f.id === ui.folder) ? { folder: ui.folder } : {});
  },
  hidekb() { document.activeElement?.blur?.(); },
  star() { edit({ star: !cur.star }, 1); paintEd(); },
  edck() { if (blank(cur)) return; tick(cur.id); if (cur) { $("e-rep").value = cur.rep; paintEd(); } },
  del() { const i = cur; if (blank(i)) return closeEd(); i.trash = Date.now(); LS.set("draft", null); clearTimeout(edT); edT = 0; write([i]); closeEd(); toast("휴지통으로 옮겼습니다", () => { i.trash = 0; put(i); }); },
  archlate() {
    const L = all(i => live(i) && i.kind === "todo" && !i.done && i.date && i.date < today());
    ask("지난 할일 보관", `지난 할일 ${L.length}개를 보관함으로 옮깁니다. 설정의 보관함에서 다시 꺼낼 수 있습니다.`, "모두 보관", () => { L.forEach(i => i.arch = true); put(...L); toast(`${L.length}개를 보관했습니다`, () => { L.forEach(i => i.arch = false); put(...L); }); });
  },
  emptytrash() { const L = all(i => i.trash); ask("휴지통 비우기", `${L.length}개를 완전히 삭제합니다. 되돌릴 수 없습니다.`, "삭제", () => { L.forEach(i => items.delete(i.id)); write([], L.map(i => i.id)); drawFind(); render(); }); },
  newfolder: () => folderEd(null),
  fsave() { const n = $("ef-n").value.trim(); if (!n) return $("ef-n").focus(); if (ef.id) Object.assign(fold(ef.id), { name: n, color: ef.color }); else folders.push({ id: uid(), name: n, color: ef.color }); saveF(); closePop(); render(); },
  fup() { const k = folders.findIndex(f => f.id === ef.id); folders.splice(k - 1, 0, ...folders.splice(k, 1)); saveF(); render(); folderList(); },
  fdel() { const id = ef.id, L = all(i => i.folder === id); ask("폴더 삭제", `폴더만 삭제하고 안에 있는 ${L.length}개는 ${folders.find(f => f.id === "f0").name}(으)로 옮깁니다.`, "폴더 삭제", () => { folders = folders.filter(f => f.id !== id); L.forEach(i => i.folder = "f0"); if (ui.folder === id) ui.folder = ""; saveF(); put(...L); }); },
  clearsample() { clearSample(); render(); }
};
function clearSample() { const g = all(i => i.id.startsWith("sample")).map(i => i.id); g.forEach(id => items.delete(id)); write([], g); sample = false; writeKV("sample", "off"); }
function month(n) { const [y, m] = ui.ym.split("-").map(Number); ui.ym = ds(new Date(y, m - 1 + n, 1)).slice(0, 7); render(); }
function dayMove(n) { ui.day = addD(ui.day, n); ui.ym = ui.day.slice(0, 7); render(); }
const whenDate = () => ui.when === "" ? "" : addD(today(), +ui.when);

document.addEventListener("click", e => {
  const b = e.target.closest("button,.scrim"); if (!b || b.type === "submit" && b.form) return;
  const d = b.dataset;
  if (d.a) A[d.a]?.();
  else if (d.tab) go(d.tab);
  else if (d.ck) tick(d.ck);
  else if (d.id) { const i = items.get(d.id); if (i) openEd(i); }
  else if (d.d) { if (Date.now() - swT > 350) { ui.day = d.d; render(); $("s-day").scrollTop = 0; } }
  else if (d.f) { ui.folder = d.f; ui.sc.notes = 0; go("notes"); }
  else if (d.g) { ui.open[d.g] = !(ui.open[d.g] ?? d.g !== "done"); render(); }
  else if ("w" in d) { ui.when = d.w; render(); }
  else if (d.more) { lim[d.more] = (lim[d.more] || +d.step) + +d.step * 3; d.more === "find" ? drawFind() : V[ui.tab](); }
  else if (d.back) { const i = items.get(d.back); if (fm === "arch") i.arch = false; else i.trash = 0; put(i); toast("복원했습니다"); }
  else if (d.k) { if (b.parentNode.id === "d-kind") { ui.dkind = d.k; drawDay(); keep(); $("q-day").focus(); } else { edit({ kind: d.k, folder: cur.folder === "f0" && d.k === "todo" ? "f1" : cur.folder === "f1" && d.k === "note" ? "f0" : cur.folder }, 1); paintEd(); } }
  else if (d.ef) folderEd(fold(d.ef));
  else if (d.c) { ef.color = d.c; b.parentNode.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b)); }
});
document.addEventListener("submit", e => {
  e.preventDefault(); const q = e.target.dataset.q, n = e.target.querySelector("input"), t = n.value.trim(); if (!t) return n.focus();
  n.value = ""; LS.set("q." + n.id, null);
  if (q === "day") put(mk(ui.dkind === "todo" ? { kind: "todo", title: t, folder: "f1", date: ui.day } : { body: t, date: ui.day }));
  else if (q === "todo") put(mk({ kind: "todo", title: t, folder: "f1", date: whenDate() }));
  else put(mk({ body: t, date: today(), folder: q === "notes" && folders.some(f => f.id === ui.folder) ? ui.folder : "f0" }));
  if (q === "day" || q === "todo") n.focus();
});
$("e-title").addEventListener("input", e => edit({ title: e.target.value }));
$("e-body").addEventListener("input", e => { edit({ body: e.target.value }); follow(); });
$("ed").addEventListener("focusin", e => { if (e.target === $("e-body") || e.target === $("e-title")) { $("ed").classList.add("typing"); follow(); setTimeout(follow, 350); } });
$("ed").addEventListener("focusout", () => $("ed").classList.remove("typing"));
$("e-kb").addEventListener("mousedown", e => e.preventDefault());
document.addEventListener("selectionchange", follow);
$("e-title").addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); $("e-body").focus(); } });
$("e-date").addEventListener("change", e => { edit({ date: e.target.value }, 1); metaMark(); });
$("e-time").addEventListener("change", e => { edit({ time: e.target.value }, 1); metaMark(); });
$("e-rep").addEventListener("change", e => edit({ rep: e.target.value }, 1));
$("e-folder").addEventListener("change", e => { edit({ folder: e.target.value }, 1); paintEd(); });
$("n-folder").addEventListener("change", e => { ui.folder = e.target.value; render(); $("s-notes").scrollTop = 0; });
$("c-pick").addEventListener("change", e => { if (e.target.value) { ui.ym = e.target.value; render(); } });
$("f-q").addEventListener("input", () => { lim.find = 0; drawFind(); });
$("file").addEventListener("change", e => { const f = e.target.files[0]; e.target.value = ""; if (f) restore(f); });
document.addEventListener("change", e => { if (e.target.id === "set-team") { cfg.shift = !!e.target.value; if (e.target.value) cfg.team = e.target.value; saveC(); render(); } });
for (const q of ["q-home", "q-notes", "q-todo", "q-day"]) { $(q).value = LS.get("q." + q) || ""; $(q).addEventListener("input", e => LS.set("q." + q, e.target.value || null)); } // 추가 전 쓰던 글도 보존
for (const k of ["home", "notes", "todo"]) { let t = 0; $("s-" + k).addEventListener("scroll", () => { clearTimeout(t); t = setTimeout(() => { if (ui.tab === k) { ui.sc[k] = $("s-" + k).scrollTop; keep(); } }, 120); }, { passive: true }); }
let sx = 0, sy = 0, swT = 0;
$("cal").addEventListener("touchstart", e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
$("cal").addEventListener("touchend", e => { const t = e.changedTouches[0], x = t.clientX - sx; if (Math.abs(x) > 55 && Math.abs(x) > 1.6 * Math.abs(t.clientY - sy)) { swT = Date.now(); month(x < 0 ? 1 : -1); } }, { passive: true });
document.addEventListener("keydown", e => { if (e.key === "Escape") { if (!$("pop").hidden) closePop(); else if (cur) closeEd(); else if (!$("find").hidden) A.closefind(); else if (ui.day) A.closeday(); } });

/* ---------- 화면을 떠날 때 저장, 돌아올 때 그대로 ---------- */
let seen = today();
function leave() { if (cur) { const a = document.activeElement; ui.caret = a === $("e-body") || a === $("e-title") ? [a.id, a.selectionStart, $("e-body").scrollTop] : ["", 0, $("e-body").scrollTop]; if (edT) flush(); } keep(); }
addEventListener("pagehide", leave);
document.addEventListener("visibilitychange", () => { if (document.hidden) leave(); else if (seen !== today()) { seen = today(); render(); } });
new ResizeObserver(() => { if (folders.length && ui.tab === "cal" && !cur) V.cal(); }).observe($("cal"));

/* ---------- 예시 (시험판 전용) ---------- */
function seed() {
  const t = today(), n = Date.now(), S = (k, o) => ({ ...mk(o), id: "sample" + k, created: n - k * 36e5, updated: n - k * 36e5 });
  const m = t.slice(0, 7);
  return [
    S(1, { body: "장보기\n양파, 감자, 두부\n우유 2개\n키친타월", folder: "f4", date: t, skin: 2 }),
    S(2, { kind: "todo", title: "카드 대금 이체", folder: "f1", date: t, time: "14:00", rep: "m", skin: 1 }),
    S(3, { kind: "todo", title: "자동차 보험 갱신 비교", body: "만기 전에 3곳 견적", folder: "f1", date: t }),
    S(4, { title: "회의 메모", body: "다음 점검 일정 확인\n부품 재고 목록 공유\n담당자에게 회신", folder: "f2", date: addD(t, -1), skin: 5, star: true }),
    S(5, { kind: "todo", title: "치과 예약 전화", folder: "f1", date: addD(t, 1) }),
    S(6, { kind: "todo", title: "가족 모임 식당 예약", folder: "f1", date: addD(t, 5), skin: 4 }),
    S(7, { title: "읽을 책", body: "도서관 반납일 확인\n새로 나온 소설 두 권", folder: "f5", date: addD(t, -3), skin: 3 }),
    S(8, { kind: "todo", title: "택배 반품 접수", folder: "f1", date: addD(t, -2) }),
    S(9, { title: "여행 준비", body: "숙소 후보 정리\n기차 시간표", folder: "f3", date: addD(t, -5), skin: 6 }),
    S(10, { kind: "todo", title: "필터 교체", folder: "f1", date: m + "-10", done: n - 9e8 }),
    S(11, { title: "아이디어", body: "사진 정리 자동화\n월별로 폴더 나누기", folder: "f6", date: m + "-14", skin: 7 }),
    S(12, { kind: "todo", title: "오래된 노트 정리", folder: "f1" })
  ];
}

/* ---------- 시작 ---------- */
(async () => {
  idb = await openDB();
  for (const i of await readAll()) items.set(i.id, i);
  folders = await readKV("folders") || [["f0", "일상 메모", 0], ["f1", "할일", 1], ["f2", "업무노트", 2], ["f3", "Travel diary", 5], ["f4", "장보기", 3], ["f5", "Study", 4], ["f6", "My Idea", 7]].map(([id, name, c]) => ({ id, name, color: COL[c] }));
  cfg = { ...cfg, ...(await readKV("cfg") || {}) };
  if (TRIAL) { const s = await readKV("sample"); if (!s && !items.size) { const L = seed(); L.forEach(i => items.set(i.id, i)); write(L); writeKV("sample", "on"); sample = true; } else sample = s === "on" && all(i => i.id.startsWith("sample")).length > 0; }
  const d = LS.get("draft"); // 강제 종료 직전에 쓰던 글 되살리기
  if (d?.id && !blank(d) && (!items.has(d.id) || items.get(d.id).updated < d.updated)) { items.set(d.id, d); write([d]); }
  LS.set("draft", null);
  const back = ui.ed, car = ui.caret, sc = { ...ui.sc };
  if (!V[ui.tab]) ui.tab = "home";
  render(); if ($("s-" + ui.tab)) $("s-" + ui.tab).scrollTop = sc[ui.tab] || 0;
  if (back && items.has(back) && !items.get(back).trash) { openEd(items.get(back)); if (car) { if (car[0]) { try { $(car[0]).focus(); $(car[0]).setSelectionRange(car[1], car[1]); } catch {} } $("e-body").scrollTop = car[2] || 0; } }
  else { ui.ed = null; keep(); }
  try { navigator.storage?.persist?.().catch(() => {}); } catch {}
  if (!TRIAL && "serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
})();
}
