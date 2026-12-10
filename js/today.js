/* Rootline "Today on your farm" — turns a 7-day forecast into everyday farm decisions.
 * Input: Open-Meteo forecast JSON requested in °F, mph and inches, with past_days=7, forecast_days=7.
 * Every rule below is a plain rule of thumb from US extension guidance, not a product label or agronomist.
 */
(function (root) {
  const sum = a => a.reduce((s, v) => s + (v || 0), 0);
  /* NWS heat index (Rothfusz regression, with the simple formula below 80 °F) */
  function heatIndex(T, RH) {
    const simple = 0.5 * (T + 61 + (T - 68) * 1.2 + RH * 0.094);
    if ((simple + T) / 2 < 80) return simple;
    let hi = -42.379 + 2.04901523 * T + 10.14333127 * RH - .22475541 * T * RH - .00683783 * T * T - .05481717 * RH * RH + .00122874 * T * T * RH + .00085282 * T * RH * RH - .00000199 * T * T * RH * RH;
    if (RH < 13 && T >= 80 && T <= 112) hi -= ((13 - RH) / 4) * Math.sqrt((17 - Math.abs(T - 95)) / 17);
    else if (RH > 85 && T >= 80 && T <= 87) hi += ((RH - 85) / 10) * ((87 - T) / 5);
    return hi;
  }
  function parse(j) {
    const d = j.daily, h = j.hourly, firstFc = Math.max(0, d.time.length - 7);
    const days = d.time.map((date, i) => ({ date, i, past: i < firstFc, tmin: d.temperature_2m_min[i], tmax: d.temperature_2m_max[i],
      rain: d.precipitation_sum[i] || 0, pop: d.precipitation_probability_max ? d.precipitation_probability_max[i] : null, et0: d.et0_fao_evapotranspiration[i] || 0, hours: [] }));
    const byDate = Object.fromEntries(days.map(x => [x.date, x]));
    h.time.forEach((t, k) => { const x = byDate[t.slice(0, 10)]; if (!x) return;
      x.hours.push({ hr: +t.slice(11, 13), T: h.temperature_2m[k], RH: h.relative_humidity_2m[k], pop: h.precipitation_probability[k] ?? 0, p: h.precipitation[k] || 0,
        w: h.wind_speed_10m[k], g: h.wind_gusts_10m[k], st: h.soil_temperature_6cm[k], sm: h.soil_moisture_3_to_9cm[k] }); });
    return { days, fc: days.slice(firstFc), past: days.slice(0, firstFc), tz: j.timezone, hourly: h };
  }
  const fmtHr = h => `${h % 12 || 12}${h < 12 ? " am" : " pm"}`;
  /* ctx: { group: "fruit"|"field", stageFor(dayIndex) -> [gdd,name,c10,c90]|null, soilMin, cropNoun, month } */
  function decide(F, ctx) {
    const all = F.days, rows = [];
    const at = x => all.indexOf(x);
    /* 1. frost */
    rows.push({ id: "frost", name: "Frost & freeze", cells: F.fc.map(x => {
      const lo = x.tmin, st = ctx.stageFor ? ctx.stageFor(x.date) : null;
      if (st) { const c10 = st[2];
        if (lo <= c10) return { s: "bad", t: `${Math.round(lo)}° · bud damage`, why: `Low ${Math.round(lo)}°F. At ${st[1]}, 10% of buds die at ${c10}°F and 90% at ${st[3]}°F. Run frost protection.` };
        if (lo <= c10 + 3) return { s: "warn", t: `${Math.round(lo)}° · close`, why: `Low ${Math.round(lo)}°F, within 3° of the damage point (${c10}°F) for ${st[1]}. Orchard low spots run colder; be ready.` };
        return { s: "good", t: `${Math.round(lo)}° · safe`, why: `Low ${Math.round(lo)}°F, above the ${c10}°F damage point for ${st[1]}.` }; }
      if (lo <= 28) return { s: "bad", t: `${Math.round(lo)}° · hard freeze`, why: `Low ${Math.round(lo)}°F. Hard freeze: drain irrigation lines, keep livestock water open, cover tender plants.` };
      if (lo <= 33) return { s: "warn", t: `${Math.round(lo)}° · frost`, why: `Low ${Math.round(lo)}°F. Frost likely in low spots: cover tender plants and seedlings.` };
      return { s: "good", t: `${Math.round(lo)}° low`, why: `Low ${Math.round(lo)}°F. No frost expected.` };
    }) });
    /* 2. spray window: daylight hours with wind 3–10 mph, gusts < 15, no rain now or in the next 6 h, 40–85 °F */
    rows.push({ id: "spray", name: "Spraying", cells: F.fc.map(x => {
      const H = x.hours, flat = F.days.flatMap(d => d.hours.map(h => ({ ...h, date: d.date })));
      const base = flat.findIndex(h => h.date === x.date);
      const ok = [], reasons = { wind: 0, calm: 0, rain: 0, cold: 0, hot: 0 };
      H.forEach((h, k) => { if (h.hr < 6 || h.hr > 19) return; const ahead = flat.slice(base + k, base + k + 7);
        const wet = sum(ahead.map(a => a.p)) >= 0.01 || Math.max(...ahead.map(a => a.pop)) >= 40;
        if (h.w > 10 || h.g >= 15) reasons.wind++; else if (h.w < 3) reasons.calm++; else if (wet) reasons.rain++; else if (h.T < 40) reasons.cold++; else if (h.T > 85) reasons.hot++; else ok.push(h.hr); });
      let best = [], run = [];
      ok.forEach((hr, k) => { if (k && hr !== ok[k - 1] + 1) run = []; run.push(hr); if (run.length > best.length) best = run.slice(); });
      if (best.length >= 3) return { s: "good", t: `${fmtHr(best[0])}–${fmtHr(best.at(-1) + 1)}`, why: `Good spray window ${fmtHr(best[0])}–${fmtHr(best.at(-1) + 1)}: wind 3–10 mph, no rain for 6 hours after. Always follow the product label.` };
      const main = Object.entries(reasons).sort((a, b) => b[1] - a[1])[0][0];
      const why = { wind: "Too windy: drift risk.", calm: "Too calm: dead air can mean a temperature inversion and drift.", rain: "Rain expected soon after: product would wash off.", cold: "Too cold for most products to work well.", hot: "Too hot: higher evaporation and crop injury risk." }[main];
      return best.length ? { s: "warn", t: `Short: ${fmtHr(best[0])}`, why: `Only a short window at ${fmtHr(best[0])}. ${why}` } : { s: "bad", t: { wind: "Too windy", calm: "Too calm", rain: "Rain coming", cold: "Too cold", hot: "Too hot" }[main], why };
    }) });
    /* 3. ground work / planting */
    rows.push({ id: "ground", name: ctx.group === "field" ? "Fieldwork & planting" : "Ground work", cells: F.fc.map(x => {
      const i = at(x), rain2 = (all[i - 1]?.rain || 0) + (all[i - 2]?.rain || 0), H = x.hours.filter(h => h.hr >= 8 && h.hr <= 17);
      const st = H.length ? sum(H.map(h => h.st)) / H.length : null, sm = H.length ? sum(H.map(h => h.sm)) / H.length : null;
      if (st != null && st <= 32) return { s: "bad", t: "Frozen", why: `Soil about ${Math.round(st)}°F at 2 inches: frozen ground.` };
      if (rain2 >= 0.5 || x.rain >= 0.5 || (sm != null && sm >= 0.40)) return { s: "bad", t: "Too wet", why: `${rain2 >= 0.5 ? f2(rain2) + " in of rain in the last 2 days. " : ""}Working wet soil causes compaction. Wait for it to dry.` };
      if (ctx.group === "field" && ctx.plantSeason && ctx.soilMin && st != null) {
        if (st < ctx.soilMin) return { s: "warn", t: `Soil ${Math.round(st)}°`, why: `Workable, but soil is ${Math.round(st)}°F at 2 inches; ${ctx.cropNoun} seed wants about ${ctx.soilMin}°F to germinate well.` };
        return { s: "good", t: `Plant · ${Math.round(st)}°`, why: `Soil ${Math.round(st)}°F and not too wet: good planting conditions for ${ctx.cropNoun}.` };
      }
      return { s: "good", t: "Workable", why: `Soil not frozen or saturated${st != null ? ` (about ${Math.round(st)}°F)` : ""}.` };
    }) });
    /* 4. irrigation: rain minus crop water use over the previous 7 days */
    rows.push({ id: "water", name: "Irrigation", cells: F.fc.map(x => {
      const i = at(x), win = all.slice(Math.max(0, i - 6), i + 1), bal = sum(win.map(d => d.rain)) - sum(win.map(d => d.et0));
      const H = x.hours, st = H.length ? sum(H.map(h => h.st)) / H.length : 60;
      if (st < 45 || x.tmax < 50) return { s: "na", t: "Dormant", why: "Cold soil: crops are dormant or barely using water." };
      if (bal <= -1) return { s: "bad", t: `Water ~${f1(-bal)} in`, why: `Over the past week the crop used ${f1(-bal)} in more water than fell as rain. Irrigate if you can.` };
      if (bal <= -0.5) return { s: "warn", t: "Getting dry", why: `Weekly shortfall of ${f1(-bal)} in. Check soil moisture and plan to irrigate.` };
      return { s: "good", t: "OK", why: `Rain has kept up with crop water use (balance ${bal >= 0 ? "+" : ""}${f1(bal)} in this week).` };
    }) });
    /* 5. drying window for hay / harvest: today plus next 2 days nearly dry and not humid */
    rows.push({ id: "dry", name: "Hay & harvest drying", cells: F.fc.map(x => {
      const i = at(x), next = all.slice(i, i + 3), r = sum(next.map(d => d.rain)), H = next.flatMap(d => d.hours.filter(h => h.hr >= 10 && h.hr <= 18));
      const rh = H.length ? sum(H.map(h => h.RH)) / H.length : 100;
      if (next.length === 3 && r < 0.05 && rh < 70) return { s: "good", t: "3 dry days", why: `Next 3 days: ${f2(r)} in rain, afternoon humidity about ${Math.round(rh)}%. Good to cut hay or harvest.` };
      if (sum(next.slice(0, 2).map(d => d.rain)) < 0.05) return { s: "warn", t: "Short window", why: `Dry for about 2 days, then rain or humid weather.` };
      return { s: "bad", t: "Wet", why: `${f2(r)} in of rain expected over the next 3 days.` };
    }) });
    /* 6. heat for people and animals */
    rows.push({ id: "heat", name: "Heat safety", cells: F.fc.map(x => {
      const hi = Math.max(...x.hours.map(h => heatIndex(h.T, h.RH)), -99);
      if (hi >= 103) return { s: "bad", t: `Feels ${Math.round(hi)}°`, why: `Heat index ${Math.round(hi)}°F: dangerous. Move heavy work to early morning; water, rest and shade every hour.` };
      if (hi >= 90) return { s: "warn", t: `Feels ${Math.round(hi)}°`, why: `Heat index ${Math.round(hi)}°F: caution. Plan water and shade breaks for workers; watch livestock.` };
      return { s: "good", t: x.tmax < 60 ? "Cool" : "OK", why: `Heat index stays below 90°F.` };
    }) });
    /* 7. fertilizer / manure timing before heavy rain */
    rows.push({ id: "fert", name: "Fertilizer & manure", cells: F.fc.map(x => {
      const i = at(x), r = x.rain + (all[i + 1]?.rain || 0);
      if (r >= 1) return { s: "bad", t: `Hold · ${f1(r)} in`, why: `${f1(r)} in of rain expected within a day: applied fertilizer or manure would wash off into ditches and streams.` };
      if (r >= 0.5) return { s: "warn", t: `Rain ${f1(r)} in`, why: `${f1(r)} in of rain expected within a day. Light rain can help work it in, but heavy rain causes runoff.` };
      return { s: "good", t: "OK", why: "No heavy rain expected within a day." };
    }) });
    return rows;
  }
  function f1(v) { return (+v).toFixed(1); }
  function f2(v) { return (+v).toFixed(2); }
  /* top actions for the briefing: the soonest important items */
  function briefing(F, rows) {
    const label = d => new Date(d + "T12:00:00").toLocaleDateString("en-US", { weekday: "long" });
    const out = [], find = (id, s) => { const r = rows.find(r => r.id === id); if (!r) return null; const k = r.cells.findIndex(c => c.s === s); return k < 0 ? null : { k, c: r.cells[k], day: F.fc[k].date }; };
    const frs = [find("frost", "bad"), find("frost", "warn")].filter(Boolean).sort((a, b) => a.k - b.k), fr = frs[0];
    if (fr && fr.k <= 4) out.push({ s: fr.c.s, t: `${fr.k === 0 ? "Tonight" : label(fr.day) + " night"}: ${fr.c.why}` });
    const ft = find("fert", "bad"); if (ft) out.push({ s: "bad", t: `${label(ft.day)}: ${ft.c.why} Hold applications until after it passes.` });
    const sp = find("spray", "good"); out.push(sp ? { s: "good", t: `Best spray window: ${label(sp.day)} ${sp.c.t}.` } : { s: "warn", t: "No good spray window this week (wind, rain or cold)." });
    const wa = find("water", "bad"); if (wa) out.push({ s: "bad", t: `${label(wa.day)}: ${wa.c.why}` });
    const gr = rows.find(r => r.id === "ground"); if (gr) { const c = gr.cells[0]; out.push({ s: c.s, t: `Today's ground: ${c.why}` }); }
    const he = find("heat", "bad") || find("heat", "warn"); if (he) out.push({ s: he.c.s, t: `${label(he.day)}: ${he.c.why}` });
    return out.slice(0, 4);
  }
  const API = { heatIndex, parse, decide, briefing };
  root.TODAY = API; if (typeof module !== "undefined") module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
