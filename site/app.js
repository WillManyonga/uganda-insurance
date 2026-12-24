// Uganda Insurer Explorer: reads data/uganda.json (built by `python -m ugins.views`).
const $ = id => document.getElementById(id), NS = "http://www.w3.org/2000/svg";
let D, V = new Map(), PI = {}, ROOT;
const css = v => getComputedStyle(ROOT).getPropertyValue(v).trim();
const SER = n => css(`--series-${n}`);
function el(tag, a, p) { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); p && p.appendChild(e); return e }
const fmt = (v, d = 1) => v == null || !isFinite(v) ? "n/a" : v.toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d });
const pct = (v, d = 1) => v == null || !isFinite(v) ? "n/a" : (v * 100).toFixed(d) + "%";
const bn = m => m == null ? null : m / 1000;          // data is UGX million -> UGX bn
function tip(e, h) { const t = $("tip"); t.innerHTML = h; t.style.display = "block"; const x = Math.min(e.clientX + 12, innerWidth - 330); t.style.left = x + "px"; t.style.top = (e.clientY + 12) + "px" }
function untip() { $("tip").style.display = "none" }
const table = (h, rows, hl) => `<table><tr>${h.map(x => `<th>${x}</th>`).join("")}</tr>${rows.map((r, i) => `<tr${hl && hl[i] ? ' class="hl"' : ""}>${r.map(x => `<td>${x ?? ""}</td>`).join("")}</tr>`).join("")}</table>`;
function ticks(lo, hi, n = 5) { if (hi <= lo) hi = lo + 1; const s = (hi - lo) / n, p = Math.pow(10, Math.floor(Math.log10(s))), st = [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= s); const out = []; let v = Math.floor(lo / st) * st; do { out.push(+v.toFixed(10)); v += st } while (out.at(-1) < hi - 1e-9); return out }

// ---------- data access ----------
const key = (g, s, p, l, m) => `${g}|${s}|${p}|${l}|${m}`;
const val = (g, s, p, l, m) => V.get(key(g, s, p, l, m)) ?? null;
const seg = () => $("seg").value, per = () => $("per").value, cmp = () => $("cmp").value;
const name = s => D.streams[s]?.name ?? s;
const short = s => name(s).replace(/\s*\(.*?\)/g, "").replace(/ (Life |General )?(Assurance|Insurance)( Company)?( Uganda)?$/, "").replace(/ Uganda$/, "").replace(/ Health Services$/, "") || name(s);
function streamsIn(g, p) { return D.stream_ids.filter(s => (val(g, s, p, "total", "gross_premium") || 0) > 0) }
function mkt(g, p, l, m, only) { let t = null; for (const s of D.stream_ids) { if (only && !only(s)) continue; const v = val(g, s, p, l, m); if (v != null) t = (t || 0) + v } return t }
const PARTS = { lr: [["net_incurred_claims"], "net_earned_premium"], rlr: [["net_incurred_claims"], "net_premium"],
  cr: [["net_incurred_claims", "commission", "management_expenses"], "net_earned_premium"], xr: [["commission", "management_expenses"], "net_earned_premium"] };
const RNAME = { lr: "loss ratio", rlr: "risk loss ratio", cr: "combined ratio", xr: "expense ratio" };
function ratio(g, s, p, l = "total", r = $("rat").value) { const [num, den] = PARTS[r]; const d = val(g, s, p, l, den); if (!(d > 0)) return null; let n = 0; for (const m of num) { const v = val(g, s, p, l, m); if (v == null) return null; n += v } return n / d }
function mratio(g, p, l = "total", r = $("rat").value) { const [num, den] = PARTS[r]; let n = 0, d = 0, k = 0; for (const s of D.stream_ids) { const dd = val(g, s, p, l, den); if (!(dd > 0)) continue; let nn = 0, ok = true; for (const m of num) { const v = val(g, s, p, l, m); if (v == null) { ok = false; break } nn += v } if (!ok) continue; n += nn; d += dd; k++ } return k ? n / d : null }
function prior(p) { const y = +p.slice(0, 4) - 1, c = `${y}Q${p.slice(-1)}`; return PI[c] != null ? c : null }
function plabel(p) { if (!p) return "n/a"; const q = p.slice(-1); return q === "4" ? `${p.slice(0, 4)} full year` : `${p.slice(0, 4)} to Q${q}` }
// one point per year: Q4 where IRA published it, else the latest quarter of that year
function yearPeriods() { const by = {}; for (const p of D.periods) by[p.slice(0, 4)] = p; return Object.values(by) }
const ylabel = p => p.endsWith("Q4") ? p.slice(0, 4) : `${p.slice(0, 4)}*`;
function lineList(g) { return Object.keys(D.line_labels[g]).filter(l => l !== "total") }
const LL = (g, l) => D.line_labels[g][l] || l;

// ---------- controls ----------
function fillInsurers() {
  const g = seg(), p = per(), cur = $("ins").value;
  const ids = D.stream_ids.filter(s => D.streams[s].segments.includes(g)).sort((a, b) => (val(g, b, p, "total", "gross_premium") || 0) - (val(g, a, p, "total", "gross_premium") || 0));
  const opts = ids.map(s => `<option value="${s}">${name(s)}${(val(g, s, p, "total", "gross_premium") || 0) > 0 ? "" : " (not reporting)"}</option>`).join("");
  $("ins").innerHTML = `<option value="">None</option>` + opts; $("ins").value = ids.includes(cur) ? cur : "";
  const pc = $("pco").value; $("pco").innerHTML = opts; $("pco").value = ids.includes(cur) ? cur : ids.includes(pc) ? pc : ids[0] || "";
}
function fillCmp() { const p = per(), pr = prior(p), cur = $("cmp").value; $("cmp").innerHTML = D.periods.filter(x => x < p).slice().reverse().map(x => `<option value="${x}">${plabel(x)}</option>`).join(""); $("cmp").value = (cur && cur < p && cur.slice(-1) === p.slice(-1)) ? cur : (pr || $("cmp").options[0]?.value || "") }
function periodFlag() {
  const p = per(), f = [];
  if (D.totals_only[p]) f.push(D.totals_only[p]);
  if (D.gaps[p]) f.push(D.gaps[p]);
  if (cmp() && cmp().slice(-1) !== p.slice(-1)) f.push("The comparison period ends in a different quarter, so year-to-date growth is not like for like.");
  $("pflag").textContent = f.join(" ");
  document.querySelectorAll(".pname").forEach(e => e.textContent = plabel(p));
  document.querySelectorAll(".rname").forEach(e => e.textContent = RNAME[$("rat").value]);
}

// ---------- overview ----------
function rows() {
  const g = seg(), p = per(), c = cmp();
  return streamsIn(g, p).map(s => { const a = val(g, s, c, "total", "gross_premium"), b = val(g, s, p, "total", "gross_premium"); return { s, g1: b, g0: a, gr: a > 0 ? b / a - 1 : null, r: ratio(g, s, p) } }).sort((x, y) => y.g1 - x.g1);
}
function tiles() {
  const g = seg(), p = per(), c = cmp(), sel = $("ins").value, all = rows(), tot = all.reduce((a, r) => a + r.g1, 0), totc = mkt(g, c, "total", "gross_premium");
  let t;
  if (sel) { const r = all.find(r => r.s === sel), rk = all.findIndex(r => r.s === sel) + 1;
    t = r ? [[fmt(bn(r.g1)) + " bn", `${short(sel)}: gross premium, ${plabel(p)}`], [pct(r.gr), `Growth on ${plabel(c)}`], [`#${rk} · ${pct(r.g1 / tot)}`, "Rank and market share"],
      [pct(ratio(g, sel, p, "total", "lr")), "Loss ratio"], [pct(ratio(g, sel, p, "total", "cr")), "Combined ratio"], [pct(val(g, sel, p, "total", "net_premium") / r.g1), "Retention (net ÷ gross)"]]
      : [["n/a", `${short(sel)} did not report in ${plabel(p)}`]];
  } else {
    t = [[fmt(bn(tot)) + " bn", `UGX gross premium, ${plabel(p)}`], [pct(totc ? tot / totc - 1 : null), `Growth on ${plabel(c)}`], [all.length, "Insurers reporting"],
      [pct(all.slice(0, 5).reduce((a, r) => a + r.g1, 0) / tot), "Top-5 share"], [pct(mratio(g, p, "total", "lr")), "Loss ratio (market)"], [pct(mratio(g, p, "total", "cr")), "Combined ratio (market)"]];
  }
  $("tiles").innerHTML = t.map(([b, s]) => `<div class="tile"><b>${b}</b><span>${s}</span></div>`).join("");
}
function drawBubble(rs) {
  const svg = $("bubble"); svg.innerHTML = ""; const W = 640, H = 420, L = 56, R = 24, T = 40, B = 40, sel = $("ins").value;
  const pts = rs.filter(r => r.gr != null && r.r != null && r.g1 >= 500);
  if (!pts.length) { el("text", { x: W / 2, y: H / 2, "text-anchor": "middle" }, svg).textContent = "No insurer has premium in both periods and the parts of this ratio"; $("bubbleTable").innerHTML = ""; $("bubbleNote").textContent = ""; return }
  const clip = v => Math.max(-1, Math.min(v, 3));
  const xs = pts.map(r => clip(r.gr)), ys = pts.map(r => Math.min(r.r, 2.5));
  const pad = (a, b) => [a - (b - a) * .06, b + (b - a) * .06];
  const xt = ticks(...pad(Math.min(0, ...xs), Math.max(0, ...xs))), yt = ticks(...pad(Math.min(0, ...ys), Math.max(1, ...ys)));
  const X = v => L + (clip(v) - xt[0]) / (xt.at(-1) - xt[0]) * (W - L - R), Y = v => H - B - (Math.min(v, 2.5) - yt[0]) / (yt.at(-1) - yt[0]) * (H - T - B);
  yt.forEach(v => { el("line", { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: css("--grid") }, svg); el("text", { x: L - 6, y: Y(v) + 4, "text-anchor": "end" }, svg).textContent = pct(v, 0) });
  xt.filter(v => v <= 3).forEach(v => el("text", { x: X(v), y: H - B + 16, "text-anchor": "middle" }, svg).textContent = pct(v, 0));
  el("line", { x1: X(0), x2: X(0), y1: T, y2: H - B, stroke: css("--text-muted"), "stroke-dasharray": "3 3" }, svg);
  if ($("rat").value === "cr") el("line", { x1: L, x2: W - R, y1: Y(1), y2: Y(1), stroke: css("--text-muted"), "stroke-dasharray": "3 3" }, svg);
  el("text", { x: (L + W - R) / 2, y: H - 6, "text-anchor": "middle" }, svg).textContent = `Gross premium growth, ${plabel(cmp())} to ${plabel(per())}`;
  el("text", { x: 14, y: (T + H - B) / 2, "text-anchor": "middle", transform: `rotate(-90 14 ${(T + H - B) / 2})` }, svg).textContent = RNAME[$("rat").value][0].toUpperCase() + RNAME[$("rat").value].slice(1);
  const max = Math.max(...pts.map(r => r.g1)), rad = r => 6 + 26 * Math.sqrt(r.g1 / max);
  [...pts].sort((a, b) => b.g1 - a.g1).forEach(r => { const on = !sel || r.s === sel;
    const c = el("circle", { cx: X(r.gr), cy: Y(r.r), r: rad(r), fill: sel && on ? SER(2) : SER(1), "fill-opacity": on ? .6 : .12, stroke: css("--surface-1"), "stroke-width": 2 }, svg);
    c.onmousemove = e => tip(e, `<b>${name(r.s)}</b><br>Growth ${pct(r.gr)} · ${RNAME[$("rat").value]} ${pct(r.r)}<br>Premium ${fmt(bn(r.g1))} bn`); c.onmouseleave = untip });
  pts.slice(0, 12).concat(sel && pts.find(r => r.s === sel) && pts.findIndex(r => r.s === sel) >= 12 ? [pts.find(r => r.s === sel)] : []).forEach(r => { const on = !sel || r.s === sel;
    el("text", { x: X(r.gr), y: Y(r.r) - rad(r) - 3, "text-anchor": "middle", style: `fill:${css(on ? "--text-primary" : "--text-muted")};${sel && on ? "font-weight:700" : ""}` }, svg).textContent = short(r.s) });
  const off = pts.filter(r => r.gr > 3 || r.r > 2.5).length;
  $("bubbleNote").textContent = `${pts.length} insurers.` + (off ? ` ${off} with growth above 300% or a ratio above 250% are pinned to the edge.` : "");
  $("bubbleTable").innerHTML = table(["Insurer", "Growth", RNAME[$("rat").value], "Premium (UGX bn)"], pts.map(r => [name(r.s), pct(r.gr), pct(r.r), fmt(bn(r.g1))]));
}
function drawBars(rs) {
  const svg = $("bars"); svg.innerHTML = ""; const n = rs.length, W = 640, L = 190, R = 50, T = 8, rowH = Math.max(26, Math.min(38, 400 / Math.max(n, 1))), H = T + n * rowH + 24, sel = $("ins").value;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const all = rows(), rank = new Map(all.map((r, i) => [r.s, i + 1]));
  const vs = rs.flatMap(r => [bn(r.g1), bn(r.g0)]).filter(v => v != null), xt = ticks(0, Math.max(...vs, 1), 4), x = v => L + v / xt.at(-1) * (W - L - R);
  xt.forEach(v => { el("line", { x1: x(v), x2: x(v), y1: T, y2: H - 22, stroke: css("--grid") }, svg); el("text", { x: x(v), y: H - 6, "text-anchor": "middle" }, svg).textContent = fmt(v, 0) });
  $("barLegend").innerHTML = `<span><i class="sw" style="background:${SER(1)}"></i>${plabel(per())}</span><span><i class="sw" style="background:${SER(2)}"></i>${plabel(cmp())}</span><span>UGX bn</span>`;
  rs.forEach((r, i) => { const yy = T + i * rowH, bh = (rowH - 8) / 2, on = !sel || r.s === sel;
    el("text", { x: L - 8, y: yy + rowH / 2 + 4, "text-anchor": "end", style: `fill:${css(on ? "--text-primary" : "--text-muted")};${sel && on ? "font-weight:700" : ""}` }, svg).textContent = `${rank.get(r.s)}. ${short(r.s).slice(0, 28)}`;
    [[bn(r.g1), SER(1), 0, per()], [bn(r.g0), SER(2), bh + 2, cmp()]].forEach(([v, c, o, pp]) => { if (v == null) return;
      const b = el("rect", { x: L, y: yy + 2 + o, width: Math.max(1, x(v) - L), height: bh, rx: 2, fill: c, "fill-opacity": on ? 1 : .3 }, svg);
      b.onmousemove = e => tip(e, `<b>${name(r.s)}</b><br>${plabel(pp)}: ${fmt(v)} bn`); b.onmouseleave = untip;
      el("text", { x: x(v) + 4, y: yy + 2 + o + bh - 2, style: "font-size:10px" }, svg).textContent = fmt(v, v < 10 ? 1 : 0) }) });
  $("barTable").innerHTML = table(["Insurer", plabel(per()), plabel(cmp()), "Growth"], rs.map(r => [name(r.s), fmt(bn(r.g1)), fmt(bn(r.g0)), pct(r.gr)]));
}
function vbars(svg, pts, W, H, hiIdx) {
  svg.innerHTML = ""; const L = 56, R = 10, T = 10, B = 28; if (!pts.length) return;
  const yt = ticks(0, Math.max(...pts.map(p => p[1] || 0), 1), 4), bw = (W - L - R) / pts.length, y = v => H - B - v / yt.at(-1) * (H - T - B);
  yt.forEach(v => { el("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: css("--grid") }, svg); el("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end" }, svg).textContent = fmt(v, v < 10 ? 1 : 0) });
  pts.forEach(([lab, v, t], i) => { el("text", { x: L + i * bw + bw / 2, y: H - 10, "text-anchor": "middle" }, svg).textContent = lab; if (v == null) return;
    const b = el("rect", { x: L + i * bw + bw * .18, y: y(v), width: bw * .64, height: Math.max(0, H - B - y(v)), rx: 3, fill: i === hiIdx ? SER(2) : SER(1) }, svg);
    b.onmousemove = e => tip(e, t); b.onmouseleave = untip });
}
function drawMarket() {
  const g = seg(), sel = $("ins").value, yp = yearPeriods();
  $("marketTitle").textContent = sel ? `${name(sel)}: gross premium by year` : `${D.segment_labels[g]}: market gross premium by year`;
  const pts = yp.map(p => { const v = bn(sel ? val(g, sel, p, "total", "gross_premium") : mkt(g, p, "total", "gross_premium")); return [ylabel(p), v, `<b>${plabel(p)}</b><br>${fmt(v)} UGX bn`] });
  vbars($("market"), pts, 640, 300, yp.indexOf(per()));
  const partial = yp.filter(p => !p.endsWith("Q4")).map(plabel);
  $("marketNote").textContent = `UGX bn, year to date.${partial.length ? ` * = part year (${partial.join(", ")}).` : ""} 2017 starts at Q2: the earliest IRA workbook online is Q3 2017.`;
}
function lineChart(svg, W, H, xs, series, yfmt, yMin0 = true) {
  svg.innerHTML = ""; const L = 50, R = 120, T = 12, B = 26;
  const all = series.flatMap(s => s.v).filter(v => v != null && isFinite(v)); if (!all.length) return;
  const yt = ticks(yMin0 ? 0 : Math.min(...all), Math.max(...all), 4), X = i => L + (xs.length < 2 ? (W - L - R) / 2 : i * (W - L - R) / (xs.length - 1)), Y = v => H - B - (v - yt[0]) / (yt.at(-1) - yt[0]) * (H - T - B);
  yt.forEach(v => { el("line", { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: css("--grid") }, svg); el("text", { x: L - 6, y: Y(v) + 4, "text-anchor": "end" }, svg).textContent = yfmt(v) });
  xs.forEach((x, i) => el("text", { x: X(i), y: H - 8, "text-anchor": "middle" }, svg).textContent = x);
  const lab = [];
  series.forEach(s => { let d = "", pen = false; s.v.forEach((v, i) => { if (v == null || !isFinite(v)) { pen = false; return } d += (pen ? "L" : "M") + X(i) + " " + Y(v); pen = true });
    el("path", { d, fill: "none", stroke: s.c, "stroke-width": s.w || 2, "stroke-linejoin": "round", "stroke-opacity": s.dim ? .35 : 1 }, svg);
    s.v.forEach((v, i) => { if (v == null || !isFinite(v)) return; el("circle", { cx: X(i), cy: Y(v), r: 3, fill: s.c, stroke: css("--surface-1"), "stroke-width": 1.5, "fill-opacity": s.dim ? .35 : 1 }, svg) });
    const li = s.v.map((v, i) => v != null && isFinite(v) ? i : -1).filter(i => i >= 0).at(-1); if (li != null && s.label) lab.push({ y: Y(s.v[li]), x: X(li), t: s.label, c: s.c }) });
  lab.sort((a, b) => a.y - b.y); for (let i = 1; i < lab.length; i++) if (lab[i].y - lab[i - 1].y < 12) lab[i].y = lab[i - 1].y + 12;
  const over = lab.length ? lab.at(-1).y - (H - B - 4) : 0; if (over > 0) { lab.forEach(l => l.y -= over); for (let i = lab.length - 2; i >= 0; i--) if (lab[i + 1].y - lab[i].y < 12) lab[i].y = lab[i + 1].y - 12 }
  lab.forEach(l => el("text", { x: W - R + 6, y: l.y + 4, style: `fill:${css("--text-primary")}` }, svg).textContent = l.t);
  const col = (W - L - R) / Math.max(xs.length - 1, 1); const cross = el("line", { y1: T, y2: H - B, stroke: css("--text-muted"), "stroke-width": 1, visibility: "hidden" }, svg);
  xs.forEach((x, i) => { const r = el("rect", { x: X(i) - col / 2, y: T, width: col, height: H - T - B, fill: "transparent" }, svg);
    r.onmousemove = e => { cross.setAttribute("x1", X(i)); cross.setAttribute("x2", X(i)); cross.setAttribute("visibility", "visible");
      tip(e, `<b>${x}</b><br>` + series.filter(s => s.v[i] != null && isFinite(s.v[i])).sort((a, b) => b.v[i] - a.v[i]).map(s => `<i class="sw" style="background:${s.c}"></i>${s.name}: ${yfmt(s.v[i])}`).join("<br>")) };
    r.onmouseleave = () => { cross.setAttribute("visibility", "hidden"); untip() } });
}
function drawMratios() {
  const g = seg(), sel = $("ins").value, yp = yearPeriods(), xs = yp.map(ylabel);
  const defs = [["lr", "Loss ratio", 1], ["rlr", "Risk loss ratio", 3], ["xr", "Expense ratio", 2], ["cr", "Combined ratio", 7]];
  const f = (p, r) => sel ? ratio(g, sel, p, "total", r) : mratio(g, p, "total", r);
  const series = defs.map(([r, n, c]) => ({ name: n, label: n, c: SER(c), v: yp.map(p => f(p, r)) }));
  $("mratTitle").textContent = sel ? `${name(sel)}: ratios by year` : `${D.segment_labels[g]}: market ratios by year`;
  $("mratLegend").innerHTML = series.map(s => `<span><i class="sw" style="background:${s.c}"></i>${s.name}</span>`).join("");
  lineChart($("mrat"), 640, 300, xs, series, v => pct(v, 0));
  $("mratTable").innerHTML = table(["Year", ...defs.map(d => d[1])], yp.map((p, i) => [plabel(p), ...series.map(s => pct(s.v[i]))]));
}
function overview() { const all = rows(), sel = $("ins").value; let rs = all.slice(0, +$("topn").value); if (sel && !rs.some(r => r.s === sel)) { const r = all.find(r => r.s === sel); if (r) rs.push(r) }
  tiles(); drawBubble(rs); drawBars(rs); drawMarket(); drawMratios() }

// ---------- claims by line ----------
function claims() {
  const g = seg(), p = per(), sel = $("ins").value, r = $("rat").value, lines = lineList(g);
  $("claimsNote").textContent = `${D.segment_labels[g]}, ${plabel(p)}: each insurer's ${RNAME[r]} by business line. The black line is the market; the dashed line is 100%. Insurers with under UGX 50 m of the ratio's denominator in a line are left out; the figure beside each name is its share of the line's gross premium.` + (D.totals_only[p] ? " IRA printed no business-line split for this quarter." : "");
  const out = []; const cap = 2.5;
  for (const l of lines) {
    const den = PARTS[r][1], tot = mkt(g, p, l, "gross_premium");
    const rs = D.stream_ids.map(s => ({ s, v: ratio(g, s, p, l, r), d: val(g, s, p, l, den), w: tot ? (val(g, s, p, l, "gross_premium") || 0) / tot : null })).filter(x => x.v != null && x.d >= 50).sort((a, b) => b.v - a.v);
    if (!rs.length) continue; const m = mratio(g, p, l, r);
    const mx = Math.min(cap, Math.max(1.1, ...rs.map(x => x.v), m || 0) * 1.05), X = v => Math.min(v, cap) / mx * 100;
    const rowsH = rs.map(x => { const on = !sel || x.s === sel, cls = x.s === sel ? "sel" : x.v > 1 ? "over" : "";
      const vx = X(x.v); return `<div class="lrow${on ? "" : " dim"}" title="${name(x.s)}"><span class="nm">${short(x.s)}</span><span class="wr">${pct(x.w, 0)}</span><div class="track"><div class="mk" style="left:${X(1)}%"></div>${m != null ? `<div class="ref" style="left:${X(m)}%"></div>` : ""}<div class="stem" style="width:${vx}%"></div><div class="dot ${cls}" style="left:${vx}%"></div><span class="v" style="${vx > 70 ? `right:${100 - vx + 3}%` : `left:${vx + 3}%`}">${pct(x.v, 0)}${x.v > cap ? "+" : ""}</span></div></div>` }).join("");
    const ax = ticks(0, mx, 4).filter(t => t <= mx).map(t => `<span style="left:${X(t)}%">${pct(t, 0)}</span>`).join("");
    out.push(`<div class="lp"><h3>${LL(g, l)}</h3><p class="avg">Market ${pct(m)} · gross premium ${fmt(bn(tot))} bn · ${rs.length} insurers</p>${rowsH}<div class="lrow"><span></span><span></span><div class="axis">${ax}</div></div></div>`);
  }
  $("claimsGrid").innerHTML = out.join("") || `<p class="note">No business-line figures for this segment and period.</p>`;
  const yp = yearPeriods(), lt = lines.filter(l => yp.some(p => mratio(g, p, l, r) != null));
  const cell = v => { if (v == null) return "n/a"; const t = Math.min(Math.max(v, 0), 1.5) / 1.5; return `<span style="display:inline-block;min-width:4.5em;padding:1px 4px;border-radius:3px;background:color-mix(in srgb,var(--series-1) ${Math.round(t * 55)}%,transparent);color:var(--text-primary)">${pct(v, 0)}</span>` };
  $("claimsHeat").innerHTML = table(["Line", ...yp.map(ylabel)], [...lt, "total"].map(l => [LL(g, l), ...yp.map(p => cell(mratio(g, p, l, r)))]));
}

// ---------- market share ----------
function topStreams(g, p, n = 8) { return rows().slice(0, n).map(r => r.s) }
function share() {
  const g = seg(), p = per(), yp = yearPeriods(), xs = yp.map(ylabel), sel = $("ins").value;
  let top = topStreams(g, p); if (sel && !top.includes(sel) && (val(g, sel, p, "total", "gross_premium") || 0) > 0) top = [...top.slice(0, 7), sel];
  const tot = yp.map(q => mkt(g, q, "total", "gross_premium"));
  const series = top.map((s, i) => ({ name: name(s), label: short(s), c: SER(i + 1), w: s === sel ? 3 : 2, dim: sel && s !== sel, v: yp.map((q, j) => { const v = val(g, s, q, "total", "gross_premium"); return v != null && tot[j] ? v / tot[j] : null }) }));
  series.push({ name: "Other", label: "Other", c: css("--other"), v: yp.map((q, j) => tot[j] ? 1 - top.reduce((a, s) => a + (val(g, s, q, "total", "gross_premium") || 0), 0) / tot[j] : null) });
  $("shareLegend").innerHTML = series.map(s => `<span><i class="sw" style="background:${s.c}"></i>${s.name}</span>`).join("");
  lineChart($("shareChart"), 960, 360, xs, series, v => pct(v, 0));
  const ids = D.stream_ids.filter(s => yp.some(q => (val(g, s, q, "total", "gross_premium") || 0) > 0)).sort((a, b) => (val(g, b, p, "total", "gross_premium") || 0) - (val(g, a, p, "total", "gross_premium") || 0));
  const rk = yp.map(q => new Map(streamsIn(g, q).sort((a, b) => val(g, b, q, "total", "gross_premium") - val(g, a, q, "total", "gross_premium")).map((s, i) => [s, i + 1])));
  const cell = (s, j) => { const v = val(g, s, yp[j], "total", "gross_premium"); if (!(v > 0)) return ""; const sh = v / tot[j]; return `<span style="display:inline-block;min-width:5.5em;padding:1px 4px;border-radius:3px;background:color-mix(in srgb,var(--series-1) ${Math.round(Math.min(sh / .25, 1) * 55)}%,transparent);color:var(--text-primary)">${pct(sh)} <small>#${rk[j].get(s)}</small></span>` };
  $("shareTable").innerHTML = table(["Insurer", ...xs], ids.map(s => [name(s), ...yp.map((_, j) => cell(s, j))]), ids.map(s => s === sel));
}

// ---------- business mix ----------
function mix() {
  const g = seg(), p = per(), yp = yearPeriods().filter(q => !D.totals_only[q]), lines = lineList(g), svg = $("mixChart"); svg.innerHTML = "";
  const size = l => yp.reduce((a, q) => a + (mkt(g, q, l, "gross_premium") || 0), 0);
  const ord = lines.filter(l => size(l) > 0).sort((a, b) => size(b) - size(a)), keep = ord.length > 8 ? ord.slice(0, 7) : ord, rest = ord.filter(l => !keep.includes(l));
  const groups = [...keep.map((l, i) => ({ n: LL(g, l), ls: [l], c: SER(i + 1) })), ...(rest.length ? [{ n: "Other lines", ls: rest, c: css("--other") }] : [])];
  $("mixLegend").innerHTML = groups.map(x => `<span><i class="sw" style="background:${x.c}"></i>${x.n}</span>`).join("");
  const W = 960, H = 340, L = 56, R = 10, T = 10, B = 28, data = yp.map(q => groups.map(x => x.ls.reduce((a, l) => a + (mkt(g, q, l, "gross_premium") || 0), 0) / 1000));
  const yt = ticks(0, Math.max(...data.map(d => d.reduce((a, b) => a + b, 0)), 1), 4), bw = (W - L - R) / yp.length, y = v => H - B - v / yt.at(-1) * (H - T - B);
  yt.forEach(v => { el("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: css("--grid") }, svg); el("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end" }, svg).textContent = fmt(v, 0) });
  yp.forEach((q, i) => { let acc = 0; const tot = data[i].reduce((a, b) => a + b, 0);
    el("text", { x: L + i * bw + bw / 2, y: H - 10, "text-anchor": "middle" }, svg).textContent = ylabel(q);
    groups.forEach((x, k) => { const v = data[i][k]; if (!(v > 0)) return; const y0 = y(acc), y1 = y(acc + v); acc += v;
      const r = el("rect", { x: L + i * bw + bw * .18, y: y1, width: bw * .64, height: Math.max(0, y0 - y1 - 2), fill: x.c }, svg);
      r.onmousemove = e => tip(e, `<b>${plabel(q)}</b><br>${x.n}: ${fmt(v)} bn (${pct(v / tot)})`); r.onmouseleave = untip }) });
  const miss = yearPeriods().filter(q => D.totals_only[q]).map(plabel);
  $("mixNote").textContent = `UGX bn, gross premium, year to date; * = part year.${miss.length ? ` Left out: ${miss.join(", ")} (no business-line split printed).` : ""}`;
  const ids = streamsIn(g, p).sort((a, b) => val(g, b, p, "total", "gross_premium") - val(g, a, p, "total", "gross_premium")), sel = $("ins").value;
  const cols = ord.filter(l => mkt(g, p, l, "gross_premium") > 0);
  const cell = (v, t) => { if (!(v > 0) || !t) return ""; const sh = v / t; return `<span style="display:inline-block;min-width:3.8em;padding:1px 4px;border-radius:3px;background:color-mix(in srgb,var(--series-3) ${Math.round(Math.min(sh, 1) * 55)}%,transparent);color:var(--text-primary)">${pct(sh, 0)}</span>` };
  const mt = mkt(g, p, "total", "gross_premium");
  $("mixTable").innerHTML = cols.length ? table(["Insurer", "Premium (bn)", ...cols.map(l => LL(g, l))],
    [["Market", fmt(bn(mt)), ...cols.map(l => cell(mkt(g, p, l, "gross_premium"), mt))], ...ids.map(s => { const t = val(g, s, p, "total", "gross_premium"); return [name(s), fmt(bn(t)), ...cols.map(l => cell(val(g, s, p, l, "gross_premium"), t))] })],
    [true, ...ids.map(s => s === sel)]) : `<p class="note">IRA printed no business-line split for ${plabel(p)}.</p>`;
}

// ---------- profile ----------
function profile() {
  const s = $("pco").value; if (!s) return; const st = D.streams[s], p = per(), c = cmp(), yp = yearPeriods();
  const segs = st.segments, g = segs.includes(seg()) ? seg() : segs[0];
  const all = streamsIn(g, p).sort((a, b) => val(g, b, p, "total", "gross_premium") - val(g, a, p, "total", "gross_premium")), rk = all.indexOf(s) + 1;
  const gw = val(g, s, p, "total", "gross_premium"), gc = val(g, s, c, "total", "gross_premium"), mt = mkt(g, p, "total", "gross_premium");
  $("profileTiles").innerHTML = [[gw != null ? fmt(bn(gw)) + " bn" : "n/a", `Gross premium, ${plabel(p)} (${D.segment_labels[g]})`], [pct(gc > 0 && gw != null ? gw / gc - 1 : null), `Growth on ${plabel(c)}`],
    [rk ? `#${rk} of ${all.length}` : "n/a", "Rank by premium"], [pct(gw != null && mt ? gw / mt : null), "Market share"], [pct(ratio(g, s, p, "total", "lr")), "Loss ratio"], [pct(ratio(g, s, p, "total", "cr")), "Combined ratio"]]
    .map(([b, t]) => `<div class="tile"><b>${b}</b><span>${t}</span></div>`).join("");
  const pts = yp.map(q => { const vs = segs.map(sg => [sg, val(sg, s, q, "total", "gross_premium")]).filter(x => x[1] != null); const v = vs.length ? vs.reduce((a, x) => a + x[1], 0) : null;
    return [ylabel(q), bn(v), `<b>${plabel(q)}</b><br>` + vs.map(([sg, x]) => `${D.segment_labels[sg]}: ${fmt(bn(x))} bn`).join("<br>")] });
  vbars($("pGwp"), pts, 640, 260, yp.indexOf(p));
  const defs = [["lr", "Loss ratio"], ["rlr", "Risk loss ratio"], ["xr", "Expense ratio"], ["cr", "Combined ratio"]];
  $("pRat").innerHTML = table(["Year", ...defs.map(d => d[1]), "Market combined"], yp.filter(q => val(g, s, q, "total", "gross_premium") != null).map(q => [plabel(q), ...defs.map(([r]) => pct(ratio(g, s, q, "total", r))), pct(mratio(g, q, "total", "cr"))]));
  const ls = lineList(g).filter(l => val(g, s, p, l, "gross_premium") > 0);
  $("pLines").innerHTML = ls.length ? table(["Line", "Gross premium (bn)", "Share of insurer", "Share of market line", RNAME[$("rat").value]],
    ls.map(l => { const v = val(g, s, p, l, "gross_premium"); return [LL(g, l), fmt(bn(v)), pct(v / gw), pct(v / mkt(g, p, l, "gross_premium")), pct(ratio(g, s, p, l))] })) : `<p class="note">No business-line split for ${plabel(p)}.</p>`;
  $("pHist").innerHTML = `<p class="note">Reports ${plabel(st.first)} to ${plabel(st.last)}${st.group ? ` · Group: ${st.group}` : ""} · Segments: ${segs.map(x => D.segment_labels[x]).join(", ")}</p>` +
    table(["Reporting entity", "Segment", "Status", "Notes"], st.companies.map(x => [x.name, D.segment_labels[x.segment] || x.segment, x.status, x.notes]));
}

// ---------- underwriting ----------
function uw() {
  const g = seg(), p = per(), sel = $("ins").value, svg = $("uwChart"); svg.innerHTML = "";
  const parts = [["net_incurred_claims", "Net incurred claims", SER(1)], ["commission", "Commission", SER(4)], ["management_expenses", "Management expenses", SER(7)]];
  $("uwLegend").innerHTML = parts.map(x => `<span><i class="sw" style="background:${x[2]}"></i>${x[1]}</span>`).join("") + `<span>per 100 of net earned premium</span>`;
  const rs = streamsIn(g, p).map(s => { const nep = val(g, s, p, "total", "net_earned_premium"), v = parts.map(x => val(g, s, p, "total", x[0])); return { s, nep, v } })
    .filter(r => r.nep > 50 && r.v.every(x => x != null)).map(r => ({ ...r, c: r.v.map(x => x / r.nep), cr: r.v.reduce((a, b) => a + b, 0) / r.nep })).sort((a, b) => a.cr - b.cr);
  if (!rs.length) { el("text", { x: 480, y: 60, "text-anchor": "middle" }, svg).textContent = "No insurer reports claims, commission and expenses for this period"; $("uwTable").innerHTML = ""; }
  else {
    const m = mratio(g, p, "total", "cr"), W = 960, L = 200, R = 70, T = 8, rowH = 24, H = T + (rs.length + 1) * rowH + 24; svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const cap = Math.min(2.5, Math.max(1.2, ...rs.map(r => r.cr)) * 1.05), xt = ticks(0, cap, 5).filter(t => t <= cap + 1e-9), x = v => L + Math.min(v, cap) / cap * (W - L - R);
    xt.forEach(v => { el("line", { x1: x(v), x2: x(v), y1: T, y2: H - 22, stroke: css("--grid") }, svg); el("text", { x: x(v), y: H - 6, "text-anchor": "middle" }, svg).textContent = fmt(v * 100, 0) });
    el("line", { x1: x(1), x2: x(1), y1: T, y2: H - 22, stroke: css("--text-muted"), "stroke-dasharray": "4 3" }, svg);
    [{ s: "_m", c: null, cr: m, label: "Market" }, ...rs].forEach((r, i) => { const yy = T + i * rowH, on = !sel || r.s === sel || r.s === "_m";
      el("text", { x: L - 8, y: yy + rowH / 2 + 4, "text-anchor": "end", style: `fill:${css(on ? "--text-primary" : "--text-muted")};${r.s === sel || r.s === "_m" ? "font-weight:700" : ""}` }, svg).textContent = r.label || short(r.s).slice(0, 30);
      if (r.s === "_m") { if (m != null) { el("rect", { x: L, y: yy + 5, width: Math.max(1, x(m) - L), height: rowH - 10, rx: 2, fill: css("--text-muted") }, svg); el("text", { x: x(m) + 4, y: yy + rowH / 2 + 4 }, svg).textContent = fmt(m * 100, 0) } return }
      let acc = 0; r.c.forEach((v, k) => { if (v <= 0) { return } const a = x(acc), b = x(acc + v); acc += v; if (b - a < .5) return;
        const rc = el("rect", { x: a, y: yy + 5, width: Math.max(.5, b - a - (k < 2 ? 2 : 0)), height: rowH - 10, rx: 2, fill: parts[k][2], "fill-opacity": on ? 1 : .3 }, svg);
        rc.onmousemove = e => tip(e, `<b>${name(r.s)}</b><br>${parts.map((pp, j) => `${pp[1]}: ${fmt(r.c[j] * 100)}`).join("<br>")}<br>Combined: ${fmt(r.cr * 100)}`); rc.onmouseleave = untip });
      el("text", { x: x(Math.min(r.cr, cap)) + 4, y: yy + rowH / 2 + 4, style: `fill:${css(r.cr > 1 ? "--bad-ink" : "--text-secondary")}` }, svg).textContent = fmt(r.cr * 100, 0) + (r.cr > cap ? "+" : "") });
    $("uwTable").innerHTML = table(["Insurer", "Net earned premium (bn)", "Claims", "Commission", "Expenses", "Combined", "Underwriting margin"], rs.map(r => [name(r.s), fmt(bn(r.nep)), ...r.c.map(v => fmt(v * 100)), fmt(r.cr * 100), `<span class="${r.cr > 1 ? "bad" : "good"}">${pct(1 - r.cr)}</span>`]));
  }
  const yp = yearPeriods();
  $("uwTrend").innerHTML = table(["Year", "Gross premium (bn)", "Net earned premium (bn)", "Loss ratio", "Commission ratio", "Expense ratio", "Combined ratio", "Insurers in ratio"],
    yp.map(q => { const k = streamsIn(g, q).filter(s => ratio(g, s, q, "total", "cr") != null).length; const lr = mratio(g, q, "total", "lr"), cr = mratio(g, q, "total", "cr");
      const only = s => ratio(g, s, q, "total", "cr") != null, nep = mkt(g, q, "total", "net_earned_premium", only), cm = mkt(g, q, "total", "commission", only), me = mkt(g, q, "total", "management_expenses", only);
      return [plabel(q), fmt(bn(mkt(g, q, "total", "gross_premium"))), fmt(bn(mkt(g, q, "total", "net_earned_premium"))), pct(lr), pct(nep ? cm / nep : null), pct(nep ? me / nep : null), cr == null ? "n/a" : `<span class="${cr > 1 ? "bad" : "good"}">${pct(cr)}</span>`, `${k} of ${streamsIn(g, q).length}`] }));
}

// ---------- registry ----------
function registry() {
  const g = seg(), q = $("rq").value.trim().toLowerCase(), p = per();
  const list = D.stream_ids.flatMap(s => D.streams[s].companies.filter(c => c.segment === g).map(c => ({ s, c }))).filter(x => !q || (x.c.name + " " + x.c.notes + " " + D.streams[x.s].name).toLowerCase().includes(q));
  const rep = streamsIn(g, p);
  $("regTiles").innerHTML = [[rep.length, `${D.segment_labels[g]} reporting, ${plabel(p)}`], [D.stream_ids.filter(s => D.streams[s].segments.includes(g)).length, "Ever reported since 2017"],
    [D.stream_ids.flatMap(s => D.streams[s].companies).filter(c => c.segment === g && c.status !== "active").length, "Exited, merged or converted"]].map(([b, t]) => `<div class="tile"><b>${b}</b><span>${t}</span></div>`).join("");
  $("regTable").innerHTML = table(["Reporting entity", "Shown as", "Group", "Status", "First", "Last", `Premium ${plabel(p)} (bn)`, "Notes"],
    list.sort((a, b) => (val(g, b.s, p, "total", "gross_premium") || 0) - (val(g, a.s, p, "total", "gross_premium") || 0) || a.c.name.localeCompare(b.c.name))
      .map(({ s, c }) => [c.name, D.streams[s].name === c.name ? "" : D.streams[s].name, D.streams[s].group, c.status, plabel(D.streams[s].first), plabel(D.streams[s].last), fmt(bn(val(g, s, p, "total", "gross_premium"))), c.notes]));
}
function notes() {
  $("covNotes").innerHTML = `<ul class="notes"><li>Source: ${D.source}. ${D.periods.length} quarters, ${plabel(D.periods[0])} to ${plabel(D.periods.at(-1))}.</li>` +
    Object.entries(D.gaps).map(([k, v]) => `<li><b>${k}</b>: ${v}</li>`).join("") + Object.entries(D.totals_only).map(([k, v]) => `<li><b>${k}</b>: ${v}</li>`).join("") +
    `<li>Filled from the next year's prior-year column (totals only): ${D.comparative_fill.join(", ")}.</li>` +
    `<li>Check against IRA's printed totals: ${D.check.ok} agree within 0.5%, ${D.check.explained} differ for a known reason (Jubilee Health, IRA total rows that do not add up, gaps), ${D.check.check} unexplained. The full list is in the data repository's validation folder.</li>` +
    `<li>From 2024 IRA moved to IFRS 17 presentation; ratios before and after are not strictly comparable.</li><li>Data built ${D.built}.</li></ul>`;
}

// ---------- wiring ----------
const DRAW = { overview, country, licensed: regInsurers, firms: regFirms, claims, share, mix, profile, uw, registry, notes };
let tab = "overview";
function render() { periodFlag(); document.querySelector("#tabs + .bar").classList.toggle("pf", ["country", "licensed", "firms"].includes(tab)); DRAW[tab]() }
fetch("data/uganda.json").then(r => r.json()).then(d => {
  D = d; ROOT = document.querySelector(".viz-root"); d.periods.forEach((p, i) => PI[p] = i);
  for (const [g, s, p, l, m, v] of d.rows) V.set(key(d.segments[g], d.stream_ids[s], d.periods[p], d.lines[l], d.measures[m]), v);
  $("built").textContent = `Data built ${d.built}; latest quarter ${plabel(d.periods.at(-1))}.`;
  $("seg").innerHTML = d.segments.map(g => `<option value="${g}">${d.segment_labels[g]}</option>`).join("");
  $("per").innerHTML = d.periods.slice().reverse().map(p => `<option value="${p}">${plabel(p)}</option>`).join("");
  $("per").value = d.periods.at(-1); fillCmp(); fillInsurers();
  $("seg").onchange = () => { fillInsurers(); render() }; $("per").onchange = () => { fillCmp(); fillInsurers(); render() };
  ["cmp", "rat", "topn"].forEach(id => $(id).onchange = render); $("ins").onchange = () => { if ($("ins").value) $("pco").value = $("ins").value; render() };
  $("pco").onchange = render; $("rq").oninput = render;
  document.querySelectorAll("#tabs button").forEach(b => b.onclick = () => { tab = b.dataset.tab; document.querySelectorAll("#tabs button").forEach(x => x.setAttribute("aria-selected", x === b));
    document.querySelectorAll("section[id^=tab-]").forEach(s => s.hidden = s.id !== "tab-" + tab); render() });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", render);
  new MutationObserver(render).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  render();
}).catch(e => { document.querySelector(".sub").textContent = "Could not load data/uganda.json: " + e });
