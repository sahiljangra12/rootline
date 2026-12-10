/* Rootline risk engine — pure functions, no DOM. Runs in the browser and in Node (for tests).
 * Input: daily reanalysis series from the Open-Meteo archive API (°C, mm).
 * Everything inside works in US units: °F and inches.
 */
(function (root) {
  const C2F = c => (c == null ? null : c * 9 / 5 + 32);
  const MM2IN = m => (m == null ? null : m / 25.4);

  /* ---------- data ---------- */
  function parseDaily(json) {
    const d = json.daily, n = d.time.length;
    const out = { n, date: d.time, year: new Int16Array(n), month: new Int8Array(n), doy: new Int16Array(n),
      tmin: new Float32Array(n), tmax: new Float32Array(n), prcp: new Float32Array(n), et0: new Float32Array(n), ok: new Uint8Array(n),
      lat: json.latitude, lon: json.longitude, elev: json.elevation, byYear: {} };
    for (let i = 0; i < n; i++) {
      const s = d.time[i], y = +s.slice(0, 4), m = +s.slice(5, 7), dd = +s.slice(8, 10);
      out.year[i] = y; out.month[i] = m;
      out.doy[i] = Math.round((Date.UTC(y, m - 1, dd) - Date.UTC(y, 0, 1)) / 864e5) + 1;
      const a = d.temperature_2m_min[i], b = d.temperature_2m_max[i], p = d.precipitation_sum[i], e = d.et0_fao_evapotranspiration ? d.et0_fao_evapotranspiration[i] : 0;
      out.ok[i] = (a != null && b != null && p != null) ? 1 : 0;
      out.tmin[i] = C2F(a ?? NaN); out.tmax[i] = C2F(b ?? NaN); out.prcp[i] = MM2IN(p ?? NaN); out.et0[i] = MM2IN(e ?? 0);
      (out.byYear[y] = out.byYear[y] || [i, i])[1] = i;
    }
    return out;
  }
  /* full years only (Jan 1 – Dec 31 present with ≥ 360 valid days) */
  function completeYears(D) {
    return Object.keys(D.byYear).map(Number).filter(y => {
      const [a, b] = D.byYear[y]; let v = 0; for (let i = a; i <= b; i++) v += D.ok[i];
      return D.month[a] === 1 && D.doy[a] === 1 && D.month[b] === 12 && v >= 360;
    });
  }
  function each(D, y, fn) { const r = D.byYear[y]; if (!r) return; for (let i = r[0]; i <= r[1]; i++) if (D.ok[i]) fn(i); }

  /* ---------- phenology & frost ----------
   * Bud development is driven by heat: growing degree-days base 42 °F from March 1.
   * Each day takes the bud stage whose GDD threshold has been reached, so a warm March
   * (as in 2012) pushes buds into tender stages early. scale (>0) stretches all thresholds,
   * used to calibrate to a grower's own typical bloom date. */
  const gdd42 = (hi, lo) => Math.max(0, (hi + lo) / 2 - 42);
  function budKill(T, c10, c90) {
    const mid = (c10 + c90) / 2, s = (c10 - c90) / 4.3944;
    return 1 / (1 + Math.exp((T - mid) / s));
  }
  function stageForGDD(crop, g, scale) {
    const k = scale || 1; if (g < crop.stages[0][0] * k || g > crop.endGDD * k) return null;
    let cur = null; for (const s of crop.stages) if (g >= s[0] * k) cur = s; return cur;
  }
  /* walk one spring; returns per-day records Mar 1 – Jun 30 */
  function spring(D, y, crop, scale) {
    const out = []; let g = 0;
    each(D, y, i => { const m = D.month[i]; if (m < 3 || m > 6) return;
      out.push({ i, g, st: stageForGDD(crop, g, scale) }); g += gdd42(D.tmax[i], D.tmin[i]); });
    return out;
  }
  function estimateBloomDOY(D, y, crop, scale) {
    const k = scale || 1; for (const r of spring(D, y, crop, 1)) if (r.g >= crop.bloomGDD * k) return D.doy[r.i]; return null;
  }
  /* calibrate threshold scale so that average GDD-at-bloom matches the grower's bloom day-of-year */
  function calibrate(D, years, crop, bloomDOY) {
    const gs = []; for (const y of years) for (const r of spring(D, y, crop, 1)) if (D.doy[r.i] === bloomDOY) { gs.push(r.g); break; }
    const m = gs.length ? gs.reduce((a, b) => a + b, 0) / gs.length : crop.bloomGDD;
    return Math.min(2.5, Math.max(0.4, m / crop.bloomGDD));
  }
  /* off = how many °F the orchard runs colder than the reanalysis grid on frost nights */
  function frostSeason(D, y, crop, scale, off) {
    let survive = 1, worst = null, minT = Infinity; const o = off || 0;
    for (const r of spring(D, y, crop, scale)) { if (!r.st) continue; const i = r.i, st = r.st, T = D.tmin[i] - o;
      const k = budKill(T, st[2], st[3]); if (k > 0.001) survive *= (1 - k);
      if (T < minT) minT = T;
      if (!worst || k > worst.k) worst = { k, date: D.date[i], t: T, stage: st[1] }; }
    return { year: y, bloom: estimateBloomDOY(D, y, crop, scale), kill: 1 - survive, worst, minT: isFinite(minT) ? minT : null };
  }
  function stageOnDate(D, dateStr, crop, scale) {
    const i0 = D.date.indexOf(dateStr); if (i0 < 0) return null;
    for (const r of spring(D, D.year[i0], crop, scale)) if (r.i === i0) return r.st ? { stage: r.st, gdd: r.g } : { stage: null, gdd: r.g };
    return null;
  }

  /* ---------- seasonal indices ---------- */
  const inWin = (m, a, b) => (a <= b ? m >= a && m <= b : m >= a || m <= b);
  const IDX = {
    rain: (D, y, o) => { let s = 0; each(D, y, i => { if (inWin(D.month[i], o.m1, o.m2)) s += D.prcp[i]; }); return s; },
    water: (D, y, o) => { let s = 0; each(D, y, i => { if (inWin(D.month[i], o.m1, o.m2)) s += D.prcp[i] - D.et0[i]; }); return s; },
    hot: (D, y, o) => { let s = 0; each(D, y, i => { if (inWin(D.month[i], o.m1, o.m2) && D.tmax[i] >= o.thr) s++; }); return s; },
    wet3: (D, y, o) => {
      let best = 0; const r = D.byYear[y]; if (!r) return 0;
      for (let i = r[0] + 2; i <= r[1]; i++) if (inWin(D.month[i], o.m1, o.m2)) best = Math.max(best, D.prcp[i] + D.prcp[i - 1] + D.prcp[i - 2]);
      return best;
    },
    frostAfterPlant: (D, y, o) => { let s = 0; each(D, y, i => { const r = D.doy[i] - o.plant; if (r >= 0 && r <= 45 && D.tmin[i] <= 32) s++; }); return s; },
    frostKill: (D, y, o) => 100 * frostSeason(D, y, o.crop, o.scale, o.off).kill,
    bloomMin: (D, y, o) => { const f = frostSeason(D, y, o.crop, o.scale, o.off); return f.minT == null ? 50 : f.minT; }
  };
  function series(D, years, key, opt) { return years.map(y => IDX[key](D, y, opt)); }

  /* ---------- statistics ---------- */
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
  const sd = a => { const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / Math.max(1, a.length - 1)); };
  function quantile(a, q) { const s = [...a].sort((x, y) => x - y), p = (s.length - 1) * q, l = Math.floor(p); return s[l] + (s[Math.min(l + 1, s.length - 1)] - s[l]) * (p - l); }
  function lnGamma(z) { const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    let x = z, y = z, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015; for (const c of g) s += c / ++y; return -t + Math.log(2.5066282746310005 * s / x); }
  function betacf(a, b, x) { let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap; d = 1 / (Math.abs(d) < 1e-30 ? 1e-30 : d); let h = d;
    for (let m = 1; m <= 200; m++) { const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2)); d = 1 + aa * d; d = 1 / (Math.abs(d) < 1e-30 ? 1e-30 : d); c = 1 + aa / c; c = Math.abs(c) < 1e-30 ? 1e-30 : c; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2)); d = 1 + aa * d; d = 1 / (Math.abs(d) < 1e-30 ? 1e-30 : d); c = 1 + aa / c; c = Math.abs(c) < 1e-30 ? 1e-30 : c; const del = d * c; h *= del; if (Math.abs(del - 1) < 3e-12) break; }
    return h; }
  function ibeta(x, a, b) { if (x <= 0) return 0; if (x >= 1) return 1;
    const bt = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b; }
  const tTwoSided = (t, df) => ibeta(df / (df + t * t), df / 2, 0.5);
  /* ordinary least squares y = a + b·x with a two-sided t-test on the slope */
  function ols(x, y) {
    const n = x.length, mx = mean(x), my = mean(y); let sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) { sxx += (x[i] - mx) ** 2; sxy += (x[i] - mx) * (y[i] - my); }
    const b = sxy / sxx, a = my - b * mx; let sse = 0; for (let i = 0; i < n; i++) sse += (y[i] - a - b * x[i]) ** 2;
    const se = Math.sqrt(sse / (n - 2) / sxx), t = se > 0 ? b / se : 0;
    return { a, b, se, t, p: se > 0 ? tTwoSided(t, n - 2) : 1, n };
  }
  /* Gumbel (EV1) fitted by L-moments; returns return-level function. kind "max" or "min" */
  function gumbel(a, kind) {
    const x = (kind === "min" ? a.map(v => -v) : a).slice().sort((p, q) => p - q), n = x.length;
    let b1 = 0; for (let i = 0; i < n; i++) b1 += (i / (n - 1)) * x[i]; b1 /= n;
    const l1 = mean(x), l2 = 2 * b1 - l1, alpha = l2 / Math.LN2, xi = l1 - 0.5772156649 * alpha;
    const rl = T => { const v = xi - alpha * Math.log(-Math.log(1 - 1 / T)); return kind === "min" ? -v : v; };
    return { xi, alpha, rl };
  }
  function mulberry32(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  /* ---------- parametric policy (burn analysis) ---------- */
  function payout(v, p) {
    if (!isFinite(v)) return 0;
    const span = Math.abs(p.trigger - p.exit) || 1e-9;
    const depth = p.dir === "below" ? p.trigger - v : v - p.trigger;
    return p.limit * Math.min(1, Math.max(0, depth / span));
  }
  /* years, raw index values, policy {trigger, exit, limit, dir, detrend, load, refYear} */
  function priceBurn(years, vals, p) {
    const fit = ols(years, vals), ref = p.refYear || Math.max(...years);
    const adj = !!p.detrend && fit.p < 0.05;
    const used = adj ? vals.map((v, i) => v + fit.b * (ref - years[i])) : vals.slice();
    const pay = used.map(v => payout(v, p));
    const el = mean(pay), s = sd(pay), rnd = mulberry32(20261210), B = 4000, boots = new Float64Array(B);
    for (let k = 0; k < B; k++) { let t = 0; for (let j = 0; j < pay.length; j++) t += pay[Math.floor(rnd() * pay.length)]; boots[k] = t / pay.length; }
    const bs = Array.from(boots);
    return { pay, used, fit, adj, el, sd: s, freq: pay.filter(v => v > 0).length / pay.length, worst: Math.max(...pay),
      lo: quantile(bs, 0.05), hi: quantile(bs, 0.95), premium: el + (p.load || 0) * s, rate: p.limit ? (el + (p.load || 0) * s) / p.limit : 0 };
  }

  /* ---------- loss evidence around a date ---------- */
  function evidence(D, dateStr, halfWin) {
    const h = halfWin ?? 3, i0 = D.date.indexOf(dateStr); if (i0 < 0) return null;
    const pick = (i) => { let lo = Infinity, hi = -Infinity, p = 0, n = 0; for (let k = i - h; k <= i + h; k++) if (k >= 0 && k < D.n && D.ok[k]) { lo = Math.min(lo, D.tmin[k]); hi = Math.max(hi, D.tmax[k]); p += D.prcp[k]; n++; } return n ? { lo, hi, p } : null; };
    const ev = pick(i0), y0 = D.year[i0], doy0 = D.doy[i0], hist = [];
    for (const y of Object.keys(D.byYear).map(Number)) { if (y === y0) continue; const r = D.byYear[y]; for (let i = r[0]; i <= r[1]; i++) if (D.doy[i] === doy0) { const w = pick(i); if (w) hist.push({ y, ...w }); break; } }
    const days = []; for (let k = i0 - h; k <= i0 + h; k++) if (k >= 0 && k < D.n && D.ok[k]) days.push({ date: D.date[k], lo: D.tmin[k], hi: D.tmax[k], p: D.prcp[k] });
    const rank = (key, dirLow) => { const vs = hist.map(o => o[key]); const c = vs.filter(v => dirLow ? v < ev[key] : v > ev[key]).length; return { beyond: c, of: vs.length }; };
    return { date: dateStr, ev, days, hist, coldRank: rank("lo", true), hotRank: rank("hi", false), wetRank: rank("p", false),
      normLo: mean(hist.map(o => o.lo)), normHi: mean(hist.map(o => o.hi)), normP: mean(hist.map(o => o.p)) };
  }

  const API = { C2F, MM2IN, parseDaily, completeYears, estimateBloomDOY, calibrate, budKill, stageForGDD, stageOnDate, frostSeason, IDX, series,
    mean, sd, quantile, ols, gumbel, tTwoSided, payout, priceBurn, evidence, mulberry32 };
  root.RL = API;
  if (typeof module !== "undefined") module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
