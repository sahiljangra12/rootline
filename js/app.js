/* Rootline UI — wires the engine (js/engine.js) to the page. */
{
const $ = id => document.getElementById(id);
const C = window.CROPS, RL = window.RL;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const todayStr = () => new Date().toLocaleDateString("en-CA");
const f0 = v => (isFinite(v) ? Math.round(v).toLocaleString("en-US") : "—");
const f1 = v => (isFinite(v) ? (+v).toFixed(1) : "—");
const f2 = v => (isFinite(v) ? (+v).toFixed(2) : "—");
const money = v => (isFinite(v) ? "$" + Math.round(v).toLocaleString("en-US") : "—");
const store = { get(k) { try { return JSON.parse(localStorage.getItem("rootline:" + k)); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem("rootline:" + k, JSON.stringify(v)); } catch (e) {} } };

const S = { lat: null, lon: null, label: "", D: null, years: [], crop: "apple", cache: {} };
const EXAMPLES = [
  { t: "Smithsburg, MD · apples", lat: 39.655, lon: -77.573, crop: "apple" },
  { t: "Fort Valley, GA · peaches", lat: 32.553, lon: -83.887, crop: "peach" },
  { t: "Traverse City, MI · tart cherries", lat: 44.763, lon: -85.621, crop: "tartcherry" },
  { t: "Wenatchee, WA · apples", lat: 47.423, lon: -120.31, crop: "apple" },
  { t: "Ames, IA · corn", lat: 42.03, lon: -93.62, crop: "corn" },
  { t: "Lubbock, TX · cotton", lat: 33.58, lon: -101.85, crop: "cotton" },
  { t: "Salinas, CA · vegetables", lat: 36.68, lon: -121.66, crop: "tomato" },
  { t: "Presque Isle, ME · potatoes", lat: 46.68, lon: -68.02, crop: "potato" }
];

/* ---------- form setup ---------- */
const cropSel = $("crop");
cropSel.innerHTML = ["fruit", "field"].map(g => `<optgroup label="${g === "fruit" ? "Tree fruit (spring frost model)" : "Field crops, vegetables, forage"}">` +
  Object.entries(C).filter(([, c]) => c.group === g).map(([k, c]) => `<option value="${k}">${esc(c.name)}</option>`).join("") + "</optgroup>").join("");
/* crop tiles (big tap targets) drive the hidden select */
function pickCrop(k) {
  cropSel.value = k; document.querySelectorAll("#cropTiles button").forEach(b => b.setAttribute("aria-pressed", b.dataset.k === k));
  $("st2s").textContent = C[k].name.toUpperCase(); $("st2").classList.add("done");
}
$("cropTiles").innerHTML = [["fruit", "ORCHARD FRUIT"], ["field", "FIELD CROPS & VEGETABLES"]].map(([g, t]) => `<p class="grp">${t}</p>` +
  Object.entries(C).filter(([, c]) => c.group === g).map(([k, c]) => `<button type="button" data-k="${k}" aria-pressed="false">${esc(c.name)}</button>`).join("")).join("");
$("cropTiles").addEventListener("click", e => { const b = e.target.closest("button[data-k]"); if (b) { pickCrop(b.dataset.k); updateSteps(); } });
function updateSteps() {
  const ok1 = S.lat != null; $("st1").classList.toggle("done", ok1);
  $("st1s").textContent = ok1 ? (S.field ? `LOCKED · ${f1(S.acres)} ACRES` : "LOCKED") : "WAITING";
  $("hint1").hidden = !!S.field;
  $("st3s").textContent = ok1 ? "READY FOR LAUNCH" : "FIND YOUR FARM FIRST";
}
const SEQ = () => [...$("seq").children];
function seq(i, state) { $("seq").hidden = false; SEQ().forEach((li, j) => { li.className = j < i ? "ok" : j === i ? state : ""; }); }
const lastYear = new Date().getFullYear() - 1;
for (const id of ["y0", "y1"]) $(id).innerHTML = Array.from({ length: lastYear - 1960 + 1 }, (_, i) => 1960 + i).map(y => `<option>${y}</option>`).join("");
$("y0").value = 1981; $("y1").value = lastYear;
$("examples").innerHTML = EXAMPLES.map((e, i) => `<button type="button" class="chip" data-i="${i}">${esc(e.t)}</button>`).join("");
$("examples").addEventListener("click", e => {
  const b = e.target.closest(".chip"); if (!b) return; const x = EXAMPLES[+b.dataset.i];
  if (S.field) clearField(); setPoint(x.lat, x.lon, x.t.split(" · ")[0]); pickCrop(x.crop); $("bloom").value = ""; analyse();
});

/* ---------- map ---------- */
let BASE = null, curBase = "satellite", map = null, marker = null, fieldLayer = null, vertexLayer = null, mode = "pin", draft = [];
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
try {
  map = L.map("map", { scrollWheelZoom: false, zoomControl: false, attributionControl: true }).setView([38.5, -88], window.innerWidth < 860 ? 3 : 5);
  L.control.scale({ position: "bottomright", imperial: true, metric: false, maxWidth: 140 }).addTo(map);
  const esri = n => `https://server.arcgisonline.com/ArcGIS/rest/services/${n}/MapServer/tile/{z}/{y}/{x}`;
  BASE = {
    satellite: L.layerGroup([L.tileLayer(esri("World_Imagery"), { maxZoom: 19, maxNativeZoom: 18, attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics" }),
      L.tileLayer(esri("Reference/World_Boundaries_and_Places"), { maxZoom: 19, maxNativeZoom: 18, opacity: .8 })]),
    streets: L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; OpenStreetMap contributors" }),
    terrain: L.tileLayer(esri("World_Topo_Map"), { maxZoom: 19, maxNativeZoom: 18, attribution: "Tiles &copy; Esri, USGS, NOAA" })
  };
  BASE.satellite.addTo(map);
  map.on("click focus", () => map.scrollWheelZoom.enable());
  map.on("mouseout blur", () => map.scrollWheelZoom.disable());
  map.on("zoomend moveend", () => { $("zoomRd").textContent = `ZOOM ${Math.round(map.getZoom())}`; });
  $("zoomRd").textContent = `ZOOM ${map.getZoom()}`;
  vertexLayer = L.layerGroup().addTo(map);
  map.on("mousemove", e => { if (mode !== "draw") $("hudLL").textContent = `LAT ${e.latlng.lat.toFixed(4)} · LON ${e.latlng.lng.toFixed(4)}`; });
  map.on("click", e => {
    if (mode === "draw") {
      if (draft.length >= 3) { const p0 = map.latLngToContainerPoint(draft[0]); if (p0.distanceTo(e.containerPoint) < 18) { finishField(); return; } }
      draft.push([e.latlng.lat, e.latlng.lng]); drawDraft(); return; }
    setPoint(e.latlng.lat, e.latlng.lng, "", { fly: false }); nameSpot(); msg("Pin dropped. Drag it to adjust, or draw your field outline.");
  });
} catch (e) { $("map").innerHTML = '<p class="small" style="padding:20px">Map could not load. Search for a place instead.</p>'; }

function setPoint(lat, lon, label, o) {
  const opt = o || {};
  S.lat = +(+lat).toFixed(5); S.lon = +(+lon).toFixed(5); S.label = label || `Pinned spot ${S.lat.toFixed(3)}, ${S.lon.toFixed(3)}`;
  $("place").value = S.label; $("coords").textContent = `${S.lat.toFixed(4)}°, ${S.lon.toFixed(4)}°`;
  $("hudTR").innerHTML = `TARGET ACQUIRED<br>${esc(S.label.toUpperCase())}`;
  $("hudLL").textContent = `LAT ${S.lat.toFixed(4)} · LON ${S.lon.toFixed(4)}`;
  if (typeof updateSteps === "function" && $("st1s")) updateSteps();
  if (!map) return;
  const icon = L.divIcon({ className: "", html: '<div class="reticle"></div>', iconSize: [0, 0] });
  if (marker) marker.setLatLng([S.lat, S.lon]);
  else { marker = L.marker([S.lat, S.lon], { icon, draggable: true, keyboard: false, title: "Drag to move your farm pin" }).addTo(map);
    marker.on("dragend", () => { const ll = marker.getLatLng(); setPoint(ll.lat, ll.lng, "", { fly: false }); nameSpot(); msg("Pin moved."); }); }
  if (opt.fly !== false) {
    flyBeside([S.lat, S.lon], opt.zoom || 14);
  }
}
/* fly so the target sits in the open part of the map, clear of the console panel */
function flyBeside(ll, z) {
  const full = document.querySelector(".hero").classList.contains("full"), wide = innerWidth > 900, sz = map.getSize();
  const off = [0, 0]; void full; void wide; void sz;
  map.flyTo(map.unproject(map.project(ll, z).subtract(off), z), z, { duration: reduced ? 0 : 1.4 });
}
/* ---------- map view controls ---------- */
function setBase(k) {
  if (!map || !BASE[k] || k === curBase) return; map.removeLayer(BASE[curBase]); BASE[k].addTo(map); curBase = k;
  document.querySelectorAll("#layerMenu button").forEach(b => b.setAttribute("aria-pressed", b.dataset.layer === k));
}
function toggleFull(force) {
  const h = document.querySelector(".hero"), on = force ?? !h.classList.contains("full");
  h.classList.toggle("full", on); $("mFull").setAttribute("aria-pressed", on); $("mFullTxt").textContent = on ? "Show panel" : "Expand map";
  setTimeout(() => map && map.invalidateSize(), 50);
}
document.querySelector(".mctl").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b || !map) return;
  if (b.id === "mZin") map.zoomIn(); else if (b.id === "mZout") map.zoomOut();
  else if (b.id === "mHome") map.flyTo([38.5, -96], innerWidth < 900 ? 3 : 4, { duration: reduced ? 0 : 1.2 });
  else if (b.id === "mFit") { if (fieldLayer) map.flyToBounds(fieldLayer.getBounds(), { padding: [80, 80], duration: reduced ? 0 : 1.2 }); else if (S.lat != null) flyBeside([S.lat, S.lon], 16); else msg("Find your farm first, then this zooms to it."); }
  else if (b.id === "mLayers") { const m = $("layerMenu"); m.hidden = !m.hidden; b.setAttribute("aria-expanded", !m.hidden); }
  else if (b.id === "mFull") toggleFull();
  else if (b.dataset.layer) { setBase(b.dataset.layer); $("layerMenu").hidden = true; $("mLayers").setAttribute("aria-expanded", false); }
});
document.addEventListener("keydown", e => { if (e.key === "Escape" && document.querySelector(".hero.full")) toggleFull(false); });

/* friendly place name for a dropped pin (OpenStreetMap Nominatim, light use) */
async function nameSpot() {
  const lat = S.lat, lon = S.lon;
  try { const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=12&accept-language=en`);
    const j = await r.json(), a = j.address || {}, town = a.village || a.town || a.city || a.hamlet || a.county, st = a.state;
    if (town && lat === S.lat && lon === S.lon) setPoint(lat, lon, `Near ${town}${st ? ", " + st : ""}`, { fly: false });
  } catch (e) {}
}

/* ---------- field outline ---------- */
function geodesicAcres(pts) {
  const R = 6378137, d = Math.PI / 180; let a = 0;
  for (let i = 0; i < pts.length; i++) { const [la1, lo1] = pts[i], [la2, lo2] = pts[(i + 1) % pts.length];
    a += (lo2 - lo1) * d * (2 + Math.sin(la1 * d) + Math.sin(la2 * d)); }
  return Math.abs(a * R * R / 2) / 4046.8564224;
}
function centroid(pts) { let x = 0, y = 0; for (const [la, lo] of pts) { x += la; y += lo; } return [x / pts.length, y / pts.length]; }
function drawDraft() {
  vertexLayer.clearLayers();
  draft.forEach(([la, lo], i) => L.circleMarker([la, lo], { radius: i === 0 ? 7 : 5, color: "#fff", weight: 2, fillColor: i === 0 ? "#fc3d21" : "#4cc9f0", fillOpacity: 1, interactive: false }).addTo(vertexLayer));
  if (draft.length > 1) L.polyline(draft.length > 2 ? [...draft, draft[0]] : draft, { color: "#4cc9f0", weight: 2, dashArray: "6 5", interactive: false }).addTo(vertexLayer);
  const ac = draft.length > 2 ? geodesicAcres(draft) : 0;
  $("hudLL").textContent = draft.length > 2 ? `DRAWING · ${draft.length} CORNERS · ${f1(ac)} ACRES` : `DRAWING · ${draft.length} CORNER${draft.length === 1 ? "" : "S"} · TAP MORE`;
  $("mFinish").disabled = draft.length < 3; $("mUndo").disabled = !draft.length;
}
function setMode(m) {
  mode = m; document.querySelectorAll(".mtool").forEach(b => b.setAttribute("aria-pressed", b.dataset.mode === m));
  $("drawBar").hidden = m !== "draw"; $("map").classList.toggle("drawing", m === "draw");
  if (map) { m === "draw" ? map.doubleClickZoom.disable() : map.doubleClickZoom.enable(); }
  if (m === "draw") {
    draft = []; drawDraft();
    if (map && (map.getZoom() < 15 || S.lat != null)) { const c = S.lat != null ? [S.lat, S.lon] : map.getCenter(), z = Math.max(16, map.getZoom()), wide = window.innerWidth > 860;
      flyBeside(c, z); }
    $("hudTR").innerHTML = "DRAW MODE<br>TAP EACH CORNER OF YOUR FIELD";
    msg("Tap each corner of your field on the map. Tap the red first corner or press Done to close it.");
  } else { vertexLayer && vertexLayer.clearLayers(); }
}
function showField(pts, fly) {
  if (fieldLayer) map.removeLayer(fieldLayer);
  fieldLayer = L.polygon(pts, { color: "#4cc9f0", weight: 2.5, fillColor: "#4cc9f0", fillOpacity: .18 }).addTo(map);
  const ac = geodesicAcres(pts); S.field = pts; S.acres = ac;
  $("fieldInfo").hidden = false;
  $("fieldTxt").innerHTML = `<b>Your field:</b> <span class="num">${f1(ac)} acres</span> · ${pts.length} corners`;
  $("pAc").value = Math.max(1, Math.round(ac)); updateSteps();
  if (fly) map.flyToBounds(fieldLayer.getBounds(), { padding: [60, 60], duration: reduced ? 0 : 1.2 });
}
function finishField() {
  if (draft.length < 3) return;
  const pts = draft.slice(); setMode("pin"); showField(pts, false);
  const [la, lo] = centroid(pts); setPoint(la, lo, S.label && !S.label.startsWith("Pinned") ? S.label : "", { fly: false }); if (!S.label || S.label.startsWith("Pinned")) nameSpot();
  store.set("field", pts);
  msg(`Field saved: ${f1(S.acres)} acres. Choose your crop, then press Launch analysis.`);
}
function clearField() { if (fieldLayer) map.removeLayer(fieldLayer); fieldLayer = null; S.field = null; S.acres = null; $("fieldInfo").hidden = true; store.set("field", null); updateSteps(); msg("Field outline removed."); }
document.querySelectorAll(".mtool").forEach(b => b.addEventListener("click", () => {
  const m = b.dataset.mode;
  if (m === "locate") {
    if (!navigator.geolocation) { msg("Your browser can't share location. Type a town instead."); return; }
    msg("Finding your location…");
    navigator.geolocation.getCurrentPosition(p => { setMode("pin"); setPoint(p.coords.latitude, p.coords.longitude, "", { zoom: 16 }); nameSpot(); msg("Found you. Drag the pin to your field, or draw its outline."); },
      () => msg("Location not shared. You can type a town or tap the map instead."), { enableHighAccuracy: true, timeout: 12000 });
    return;
  }
  setMode(m === mode && m === "draw" ? "pin" : m);
}));
$("mUndo").addEventListener("click", () => { draft.pop(); drawDraft(); });
$("mFinish").addEventListener("click", finishField);
$("mCancel").addEventListener("click", () => { setMode("pin"); msg("Drawing cancelled."); });
$("fEdit").addEventListener("click", () => { setMode("draw"); if (S.field) { draft = S.field.slice(); drawDraft(); } document.getElementById("map").scrollIntoView({ block: "nearest" }); });
$("fClear").addEventListener("click", clearField);

/* ---------- place search (Open-Meteo geocoding) ---------- */
let gTimer = null;
$("place").addEventListener("input", () => {
  clearTimeout(gTimer); const q = $("place").value.trim(); if (q.length < 3) { $("sugg").hidden = true; return; }
  gTimer = setTimeout(async () => {
    try {
      const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json&countryCode=US`);
      const j = await r.json(), res = j.results || [];
      $("sugg").innerHTML = res.map((p, i) => `<li><button type="button" data-i="${i}">${esc(p.name)}${p.admin2 ? ", " + esc(p.admin2) : ""}, ${esc(p.admin1 || "")}</button></li>`).join("") || '<li class="small" style="padding:10px">No US match — try a nearby town or click the map.</li>';
      $("sugg").hidden = false; $("sugg").onclick = e => { const b = e.target.closest("button"); if (!b) return; const p = res[+b.dataset.i];
        if (S.field) clearField(); setPoint(p.latitude, p.longitude, `${p.name}, ${p.admin1 || ""}`); $("sugg").hidden = true; msg("Town found. Zoom in and drag the pin onto your field, or draw its outline."); };
    } catch (e) { $("sugg").hidden = true; }
  }, 300);
});
document.addEventListener("click", e => { if (!e.target.closest(".sugg")) $("sugg").hidden = true; });

/* ---------- fetch weather with progress ---------- */
function msg(t, pct) { $("msg").textContent = t; const b = $("bar"); b.hidden = pct == null; if (pct != null) b.firstElementChild.style.width = pct + "%"; }
async function getWeather(lat, lon, y0) {
  const end = new Date(Date.now() - 7 * 864e5).toLocaleDateString("en-CA"), key = `${lat},${lon},${y0}`;
  if (S.cache[key]) return S.cache[key];
  const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&start_date=${y0}-01-01&end_date=${end}` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,et0_fao_evapotranspiration&timezone=auto`;
  let res;
  for (let tries = 0; ; tries++) {
    res = await fetch(url);
    if (res.status !== 429 || tries >= 2) break;
    for (let s = 65; s > 0; s--) { msg(`The free weather service is busy (per-minute limit). Retrying in ${s} s…`, 2); await new Promise(r => setTimeout(r, 1000)); }
  }
  if (!res.ok) throw new Error(res.status === 429 ? "the free weather service limit was reached; try again in a few minutes" : "weather service answered " + res.status);
  const expect = (new Date().getFullYear() - y0 + 1) * 365 * 4 * 6; /* rough byte estimate */
  const rd = res.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length;
    msg(`Downloading ${Math.round(got / 1024).toLocaleString()} KB of daily weather…`, Math.min(95, 100 * got / expect)); }
  const json = JSON.parse(new TextDecoder().decode(await new Blob(parts).arrayBuffer()));
  if (!json.daily) throw new Error(json.reason || "No data for this point");
  return (S.cache[key] = RL.parseDaily(json));
}
function parseMD(s) { const m = /^(\d{1,2})[-/](\d{1,2})$/.exec((s || "").trim()); if (!m) return null; const mo = +m[1], d = +m[2];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null; return Math.round((Date.UTC(2001, mo - 1, d) - Date.UTC(2001, 0, 1)) / 864e5) + 1; }

$("finder").addEventListener("submit", e => { e.preventDefault(); analyse(); });
async function analyse() {
  if (S.lat == null) { msg("First find your farm: type a town or tap the map."); $("place").focus(); return; }
  S.crop = cropSel.value; const c = C[S.crop], y0 = +$("y0").value, y1 = +$("y1").value;
  if (y1 - y0 < 9) { msg("Use at least 10 years."); return; }
  const md = parseMD($("bloom").value); if ($("bloom").value.trim() && md == null) { msg("Write the date as month-day, e.g. 04-25."); return; }
  S.userBloom = c.group === "fruit" ? md : null; S.scale = 1; S.off = Math.max(0, Math.min(10, +$("off").value || 0)); S.plant = c.group === "field" ? (md ?? c.plantDOY) : null;
  $("go").disabled = true; let stage = 0;
  try {
    seq(0, "run"); await new Promise(r => setTimeout(r, 250)); stage = 1; seq(1, "run");
    S.D = null; const histP = getWeather(S.lat, S.lon, y0);
    try { S.F = await getForecast(S.lat, S.lon); renderToday(); document.getElementById("today").scrollIntoView(); }
    catch (e) { S.F = null; $("todayEmpty").textContent = "This week's forecast could not be loaded right now. The long-term report below still works."; }
    stage = 2; seq(2, "run"); msg("Downloading 45 years of weather for the long-term report…", 5);
    S.D = await histP;
    stage = 3; seq(3, "run");
    S.years = RL.completeYears(S.D).filter(y => y >= y0 && y <= y1);
    if (S.userBloom != null) S.scale = RL.calibrate(S.D, S.years, c, S.userBloom);
    msg(`Modelling ${S.years.length} seasons…`, 98);
    await new Promise(r => setTimeout(r, 30));
    renderRisk(); if (S.F) renderToday(); else renderPlan(); stage = 4; seq(4, "run"); await new Promise(r => setTimeout(r, 60));
    setupPolicy(); setupEvidence(); seq(6, "ok"); $("st3s").textContent = "MISSION COMPLETE";
    if (!$("welcome").hidden) $("welcomeTxt").textContent = `Welcome back, ${farmName()}. Your week is ready below.`;
    msg(`Your farm plan is ready below: this week's decisions plus ${S.years.length} years of risk history.`);
    store.set("last", { lat: S.lat, lon: S.lon, label: S.label, crop: S.crop, bloom: $("bloom").value, off: $("off").value, name: $("farmName").value });
  } catch (err) {
    seq(stage, "err"); msg("Couldn't load weather: " + err.message + ".");
  } finally { $("go").disabled = false; }
}

/* ---------- today on your farm (7-day forecast decisions) ---------- */
async function getForecast(lat, lon) {
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,relative_humidity_2m,precipitation_probability,precipitation,wind_speed_10m,wind_gusts_10m,soil_temperature_6cm,soil_moisture_3_to_9cm` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,et0_fao_evapotranspiration&past_days=7&forecast_days=7&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=auto`;
  msg("Reading this week's forecast…", 3);
  const r = await fetch(u); if (!r.ok) throw new Error("forecast " + r.status);
  return TODAY.parse(await r.json());
}
/* bud stage for a forecast date, from heat units since March 1 (archive + forecast) */
function stageFinder(F) {
  const c = C[S.crop]; if (c.group !== "fruit") return null;
  const temps = {};
  if (S.D) for (let i = 0; i < S.D.n; i++) if (S.D.ok[i]) temps[S.D.date[i]] = [S.D.tmax[i], S.D.tmin[i]];
  for (const d of F.days) temps[d.date] = [d.tmax, d.tmin];
  return date => {
    const y = +date.slice(0, 4), m = +date.slice(5, 7); if (m < 2 || m > 6) return null;
    let g = 0, miss = 0;
    for (let t = Date.UTC(y, 2, 1); ; t += 864e5) { const ds = new Date(t).toISOString().slice(0, 10); if (ds >= date) break;
      const v = temps[ds]; if (!v) { miss++; continue; } g += Math.max(0, (v[0] + v[1]) / 2 - 42); }
    return miss > 20 ? null : RL.stageForGDD(c, g, S.scale);
  };
}
const dayName = d => new Date(d + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
function renderToday() {
  const F = S.F, c = C[S.crop], mo = +F.fc[0].date.slice(5, 7);
  const ctx = { group: c.group, stageFor: stageFinder(F), soilMin: c.soilMin, cropNoun: c.noun,
    plantSeason: c.plantMonths ? mo >= c.plantMonths[0] && mo <= c.plantMonths[1] : false };
  const rows = TODAY.decide(F, ctx), brief = TODAY.briefing(F, rows); S.todayRows = rows;
  $("todayEmpty").hidden = true; $("todayBody").hidden = false;
  const now = F.fc[0].hours.find(h => h.hr === new Date().getHours()) || F.fc[0].hours[12] || {}, past7 = F.past.reduce((a, d) => a + d.rain, 0), next7 = F.fc.reduce((a, d) => a + d.rain, 0);
  $("nowStrip").innerHTML = [["Now", `${Math.round(now.T ?? F.fc[0].tmax)}°F`], ["Wind", `${Math.round(now.w ?? 0)} mph`], ["Soil, 2 in", now.st != null ? `${Math.round(now.st)}°F` : "—"],
    ["Rain last 7 days", `${f2(past7)} in`], ["Rain next 7 days", `${f2(next7)} in`]].map(([a, b]) => `<div><dt>${a}</dt><dd class="num">${b}</dd></div>`).join("");
  $("brief").innerHTML = brief.map(b => `<li class="b-${b.s}">${esc(b.t)}</li>`).join("");
  $("decTbl").innerHTML = `<thead><tr><th scope="col">Decision</th>${F.fc.map((d, i) => `<th scope="col">${i === 0 ? "Today" : dayName(d.date).split(",")[0]}</th>`).join("")}</tr></thead><tbody>` +
    rows.map((r, ri) => `<tr><th scope="row">${r.name}</th>${r.cells.map((x, ci) => `<td><button type="button" class="dc dc-${x.s}" data-r="${ri}" data-c="${ci}" title="${esc(x.why)}">${esc(x.t)}</button></td>`).join("")}</tr>`).join("") + "</tbody>";
  const name = farmName(), hr = new Date().getHours(), hello = hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening";
  const cnt = (id, st) => (rows.find(r => r.id === id)?.cells || []).filter(x => st.includes(x.s)).length;
  const bits = [], fr = cnt("frost", ["bad", "warn"]), sp = cnt("spray", ["good"]), fe = cnt("fert", ["bad"]), wa = cnt("water", ["bad"]), he = cnt("heat", ["bad", "warn"]);
  if (fr) bits.push(`${fr} cold night${fr > 1 ? "s" : ""} to watch`); bits.push(sp ? `${sp} good spray day${sp > 1 ? "s" : ""}` : "no good spray days");
  if (fe) bits.push("heavy rain coming, so hold fertilizer"); if (wa) bits.push("crops getting dry"); if (he) bits.push("hot days for your crew");
  $("greet").hidden = false; S.greetBase = `${hello}, ${name}. This week: ${bits.join(", ")}.`; $("greet").textContent = S.greetBase;
  $("acts").hidden = false; S.briefText = [$("greet").textContent, ...brief.map(b => b.t)];
  renderDiary(); renderPlan();
  $("todayFor").textContent = `${S.label} · ${c.name}${ctx.stageFor && ctx.stageFor(F.fc[0].date) ? " · bud stage: " + ctx.stageFor(F.fc[0].date)[1] : ""}`;
}
$("decTbl").addEventListener("click", e => { const b = e.target.closest(".dc"); if (!b || !S.todayRows) return;
  const r = S.todayRows[+b.dataset.r], x = r.cells[+b.dataset.c], d = S.F.fc[+b.dataset.c].date;
  document.querySelectorAll(".dc.sel").forEach(z => z.classList.remove("sel")); b.classList.add("sel");
  $("decWhy").innerHTML = `<b>${esc(r.name)} · ${esc(dayName(d))}:</b> ${esc(x.why)}`; });

/* ---------- connection: farm name, listen, share, install ---------- */
function farmName() { return ($("farmName").value || "").trim() || S.label || "your farm"; }
$("farmName").addEventListener("input", () => { const l = store.get("last"); if (l) { l.name = $("farmName").value; store.set("last", l); } });
let speaking = false;
$("listen").addEventListener("click", () => {
  if (!("speechSynthesis" in window)) { $("actMsg").textContent = "Your browser can't read aloud."; return; }
  if (speaking) { speechSynthesis.cancel(); return; }
  const u = new SpeechSynthesisUtterance((S.briefText || []).join(". ").replace(/°F/g, " degrees").replace(/(\d)\s?in\b/g, "$1 inches").replace(/–/g, " to "));
  u.lang = "en-US"; u.rate = 0.95;
  u.onstart = () => { speaking = true; $("listen").setAttribute("aria-pressed", "true"); $("listen").querySelector("span").textContent = "Stop"; };
  u.onend = u.onerror = () => { speaking = false; $("listen").setAttribute("aria-pressed", "false"); $("listen").querySelector("span").textContent = "Listen"; };
  speechSynthesis.cancel(); speechSynthesis.speak(u);
});
$("share").addEventListener("click", async () => {
  const url = location.origin + location.pathname, text = `Rootline plan for ${farmName()} (${C[S.crop].name}):\n` + (S.briefText || []).slice(1).map(t => "• " + t).join("\n") + `\n\nSee the full week: ${url}`;
  try { if (navigator.share) { await navigator.share({ title: "This week on the farm", text }); $("actMsg").textContent = "Shared."; return; } } catch (e) { if (e.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(text); $("actMsg").textContent = "Copied. Paste it into a text or WhatsApp message."; } catch (e) { $("actMsg").textContent = "Couldn't copy on this browser."; }
});
let installEvt = null; const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent), standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvt = e; $("install").hidden = false; });
if (isIOS && !standalone) $("install").hidden = false;
$("install").addEventListener("click", async () => {
  if (installEvt) { installEvt.prompt(); const r = await installEvt.userChoice; $("actMsg").textContent = r.outcome === "accepted" ? "Added to your phone." : ""; installEvt = null; $("install").hidden = true; }
  else if (isIOS) $("actMsg").textContent = "On iPhone: tap the Share button at the bottom of Safari, then \"Add to Home Screen\".";
});

/* ---------- farm diary (saved on this device) ---------- */
const DIARY_TYPES = ["Sprayed", "Planted", "Irrigated", "Fertilized", "Harvested", "Saw frost damage", "Saw storm damage"];
$("diaryQuick").innerHTML = DIARY_TYPES.map(t => `<button type="button" data-t="${t}">+ ${t}</button>`).join("");
const diaryKey = () => S.lat == null ? null : `diary:${S.lat.toFixed(3)},${S.lon.toFixed(3)}`;
function wxNow() { const d = S.F && S.F.fc[0]; if (!d) return "";
  const h = d.hours.find(x => x.hr === new Date().getHours()) || {}; return `Low ${Math.round(d.tmin)}°F · high ${Math.round(d.tmax)}°F · wind ${Math.round(h.w ?? 0)} mph · rain ${d.rain.toFixed(2)} in`; }
function addDiary(what, note) {
  const k = diaryKey(); if (!k) { $("actMsg").textContent = "Find your farm first."; return; }
  const list = store.get(k) || [], now = new Date();
  list.unshift({ at: now.toLocaleDateString("en-CA") + " " + now.toTimeString().slice(0, 5), what, note: note || "", wx: wxNow(), crop: C[S.crop].name });
  store.set(k, list.slice(0, 500)); renderDiary();
}
function renderDiary() {
  const k = diaryKey(), list = (k && store.get(k)) || [];
  $("diaryList").innerHTML = list.length ? list.map((e, i) => `<li><time>${esc(e.at)}</time><div><b>${esc(e.what)}</b>${e.note ? esc(e.note) : ""}<div class="w">${esc(e.wx)}</div></div><button type="button" data-del="${i}">Delete</button></li>`).join("")
    : '<li class="small" style="display:block">Nothing recorded yet. Tap a button above after you finish a job.</li>';
}
$("diaryQuick").addEventListener("click", e => { const b = e.target.closest("button[data-t]"); if (b) addDiary(b.dataset.t, $("diaryNote").value.trim()), $("diaryNote").value = ""; });
$("diaryAdd").addEventListener("click", () => { const n = $("diaryNote").value.trim(); if (n) { addDiary("Note", n); $("diaryNote").value = ""; } });
$("diaryList").addEventListener("click", e => { const b = e.target.closest("button[data-del]"); if (!b) return; const k = diaryKey(), list = store.get(k) || []; list.splice(+b.dataset.del, 1); store.set(k, list); renderDiary(); });
$("diaryCopy").addEventListener("click", async () => {
  const list = store.get(diaryKey()) || [], txt = `Farm diary — ${farmName()} (${S.lat?.toFixed(4)}, ${S.lon?.toFixed(4)})\n` + list.map(e => `${e.at}  ${e.what}${e.note ? ": " + e.note : ""}  [${e.wx}]`).join("\n");
  try { await navigator.clipboard.writeText(txt); $("diaryCopy").textContent = "Copied"; } catch (e) { $("diaryCopy").textContent = "Couldn't copy"; }
  setTimeout(() => $("diaryCopy").textContent = "Copy my diary", 2000);
});

/* ---------- my farm profile & personal plan ---------- */
const PF = PROFILE;
$("pfEnt").innerHTML = PF.ENTERPRISES.map(([k, t]) => `<button type="button" data-k="${k}" aria-pressed="false">${t}</button>`).join("");
$("pfWorry").innerHTML = PF.WORRIES.map(([k, t]) => `<button type="button" data-k="${k}" aria-pressed="false">${t}</button>`).join("");
const pfSel = { irr: "pfIrr", prot: "pfProt", soil: "pfSoil", ins: "pfIns", years: "pfYears", sell: "pfSell", acres: "pfAcres", sales: "pfSales" };
const pfChk = { spray: "pfSpray", crew: "pfCrew", organic: "pfOrganic", vet: "pfVet" };
function readProfile() {
  const p = {}; for (const [k, id] of Object.entries(pfSel)) p[k] = $(id).value;
  for (const [k, id] of Object.entries(pfChk)) p[k] = $(id).checked;
  p.ent = [...$("pfEnt").querySelectorAll("[aria-pressed=true]")].map(b => b.dataset.k);
  p.worry = [...$("pfWorry").querySelectorAll("[aria-pressed=true]")].map(b => b.dataset.k);
  if (p.prot === "nofrost") p.prot = "";
  return p;
}
function writeProfile(p) {
  if (!p) return;
  for (const [k, id] of Object.entries(pfSel)) if (p[k] != null) $(id).value = k === "prot" && p[k] === "" && p._protSet ? "nofrost" : p[k];
  for (const [k, id] of Object.entries(pfChk)) $(id).checked = !!p[k];
  $("pfEnt").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", (p.ent || []).includes(b.dataset.k)));
  $("pfWorry").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", (p.worry || []).includes(b.dataset.k)));
}
function profileChanged() {
  const p = readProfile(); p._protSet = $("pfProt").value === "nofrost"; store.set("profile", p);
  const pc = PF.completeness({ ...p, prot: $("pfProt").value }); $("pfPct").textContent = pc + "%"; $("pfBarI").style.width = pc + "%";
  prefillAid(p); renderPlan();
}
["pfEnt", "pfWorry"].forEach(id => $(id).addEventListener("click", e => { const b = e.target.closest("button[data-k]"); if (!b) return; b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true"); profileChanged(); }));
$("pfForm").addEventListener("input", profileChanged); $("pfForm").addEventListener("submit", e => e.preventDefault());
function prefillAid(p) {
  const ent = p.ent || [], c = C[S.crop || cropSel.value];
  $("aFruit").checked = c.group === "fruit" || ent.includes("trees") || ent.includes("berries") || ent.includes("nursery");
  $("aAnnual").checked = c.group === "field" || ent.includes("veg") || ent.includes("grain");
  $("aLive").checked = ent.includes("livestock") || ent.includes("poultry"); $("aGraze").checked = ent.includes("hay") || ent.includes("livestock"); $("aBees").checked = ent.includes("bees");
  if (p.sales) $("aRev").value = p.sales;
  if (p.ins) $("aPol").value = p.ins === "crop" ? "yes" : p.ins === "unsure" || p.ins === "none" ? "unsure" : $("aPol").value;
  renderAid();
}
function renderPlan() {
  if (!S.F && !S.P) return;
  const p = readProfile(), c = C[S.crop];
  if (!$("pfAcres").value && S.acres) $("pfAcres").value = Math.round(S.acres);
  const n = S.years ? S.years.length : 0;
  const perils = (S.P || []).map(x => { const t = trendText(x); return { id: x.id, name: x.name, level: x.level, share: x.share,
    oneIn: !x.nBad ? `not once in ${n} years` : n / x.nBad < 1.5 ? `in most years (${x.nBad} of ${n})` : `about 1 year in ${Math.round(n / x.nBad)}`, trend: t.sig === "clear trend" && t.worse }; });
  const sg = PF.suggest({ ...p, spray: p.spray }, { crop: c.name, cropGroup: c.group, perils, week: S.todayRows || [], dayLabel: i => S.F ? new Date(S.F.fc[i].date + "T12:00:00").toLocaleDateString("en-US", { weekday: "long" }) : "" });
  const groups = [["week", "This week"], ["season", "This season"], ["income", "Protect your income"], ["money", "Money & programs for you"]];
  const pc = PF.completeness({ ...p, prot: $("pfProt").value });
  $("plan").innerHTML = `<div class="plantop"><p class="small">${sg.length} suggestion${sg.length === 1 ? "" : "s"} for ${esc(farmName())}${pc < 50 ? ". Fill in more of your profile for sharper advice." : "."}</p></div>` +
    groups.map(([k, t]) => { const g = sg.filter(x => x.when === k); return g.length ? `<div><h3>${t}</h3>${g.map(x => `<div class="sg" data-p="${x.pri}"><b>${esc(x.title)}</b><p class="why">${esc(x.why)}</p><p class="do">${esc(x.todo)}</p>${x.link ? `<a href="${x.link}">${esc(x.linkText)} →</a>` : ""}</div>`).join("")}</div>` : ""; }).join("") ||
    '<p class="empty">No suggestions yet. Fill in your profile on the left.</p>';
  if (S.greetBase && sg[0]) $("greet").textContent = `${S.greetBase} Top tip: ${sg[0].title}.`;
  if (S.greetBase) S.briefText = [$("greet").textContent, ...S.briefText.slice(1)];
}
writeProfile(store.get("profile"));
{ const p0 = store.get("profile"); if (p0) { const pc = PF.completeness({ ...p0, prot: $("pfProt").value }); $("pfPct").textContent = pc + "%"; $("pfBarI").style.width = pc + "%"; } }

/* ---------- peril definitions ---------- */
function perils() {
  const c = C[S.crop], P = [], W = m => `${MON[m[0] - 1]}–${MON[m[1] - 1]}`;
  if (c.group === "fruit") P.push({ id: "frost", name: "Frost", icon: "❄", color: "--frost", key: "frostKill", opt: { crop: c, scale: S.scale, off: S.off }, unit: "% of blossoms killed", tu: "pts", dir: "above", fmt: f0,
    bad: 50, badTxt: (k, n) => `In ${k} of the last ${n} springs, frost killed half or more of the blossoms.`,
    tip: "Frost fans or wind machines, later-blooming varieties, and signing up for crop insurance or NAP before the season.",
    desc: "Share of blossoms killed by spring frost each year" });
  else P.push({ id: "frost", name: "Late frost", icon: "❄", color: "--frost", key: "frostAfterPlant", opt: { plant: S.plant }, unit: "frost nights after planting", tu: "nights", dir: "above", fmt: f0,
    bad: 1, badTxt: (k, n) => `In ${k} of the last ${n} years, there was a freezing night within 45 days after planting (${dLabel(S.plant)}).`,
    tip: "Plant a little later, use row covers on young plants, and watch the 10-day forecast at planting time.",
    desc: `Freezing nights (32 °F or colder) in the 45 days after planting on ${dLabel(S.plant)}` });
  const rainOpt = { m1: c.dry.months[0], m2: c.dry.months[1] }, rain = RL.series(S.D, S.years, "rain", rainOpt), dryLine = 0.75 * RL.quantile(rain, 0.5);
  P.push({ id: "dry", name: "Drought", icon: "☀", color: "--dry", key: "rain", opt: rainOpt, unit: `inches of rain, ${W(c.dry.months)}`, tu: "in", dir: "below", fmt: f1,
    bad: dryLine, badTxt: (k, n) => `In ${k} of the last ${n} years, rain in ${W(c.dry.months)} was less than three-quarters of normal (under ${f1(dryLine)} inches).`,
    tip: "An irrigation plan, mulch or cover crops to hold soil moisture, and drought-tolerant varieties.",
    desc: `Rain during the growing months (${W(c.dry.months)}); the dashed line marks a dry year` });
  P.push({ id: "heat", name: "Extreme heat", icon: "🌡", color: "--heat", key: "hot", opt: { m1: c.heat.months[0], m2: c.heat.months[1], thr: c.heat.f }, unit: `days at ${c.heat.f} °F or hotter`, tu: "days", dir: "above", fmt: f0,
    bad: 5, badTxt: (k, n) => `In ${k} of the last ${n} years, there were 5 or more days of ${c.heat.f} °F or hotter in ${W(c.heat.months)}.`,
    tip: "Water early in the morning, use shade cloth on vegetables, and pick heat-tolerant varieties.",
    desc: `Days of ${c.heat.f} °F or hotter in ${W(c.heat.months)}` });
  P.push({ id: "wet", name: "Heavy rain", icon: "☔", color: "--wet", key: "wet3", opt: { m1: c.wet.months[0], m2: c.wet.months[1] }, unit: "inches in the wettest 3 days", tu: "in", dir: "above", fmt: f1,
    bad: 3, badTxt: (k, n) => `In ${k} of the last ${n} years, 3 inches or more of rain fell within 3 days during ${W(c.wet.months)}.`,
    tip: "Good field drainage, grass waterways and cover crops to stop erosion, and flexible planting or harvest dates.",
    desc: `Most rain in any 3 days during ${W(c.wet.months)}` });
  for (const p of P) { p.vals = p.key === "rain" ? rain : RL.series(S.D, S.years, p.key, p.opt); p.fit = RL.ols(S.years, p.vals);
    p.nBad = p.vals.filter(v => p.dir === "below" ? v < p.bad : v >= p.bad).length; p.share = p.nBad / p.vals.length;
    p.level = p.share >= 0.2 ? "High" : p.share >= 0.07 ? "Medium" : "Low"; }
  return P;
}
function dLabel(doy) { const d = new Date(Date.UTC(2001, 0, doy)); return `${MON[d.getUTCMonth()]} ${d.getUTCDate()}`; }
function trendText(p) {
  const per = p.fit.b * 10, sig = p.fit.p < 0.05 ? "clear trend" : p.fit.p < 0.1 ? "weak signal" : "no clear trend";
  const worse = p.dir === "above" ? per > 0 : per < 0;
  const word = sig === "clear trend" ? (worse ? "↗ Getting worse" : "↘ Getting better") : "→ No clear change";
  return { per, sig, worse, word, txt: `${per >= 0 ? "+" : "−"}${p.fmt(Math.abs(per))} ${p.tu} per decade (p ${p.fit.p < 0.001 ? "< 0.001" : "= " + p.fit.p.toFixed(3)})` };
}

/* ---------- risk report ---------- */
let current = null;
function renderRisk() {
  const P = perils(), n = S.years.length, c = C[S.crop]; S.P = P;
  $("riskEmpty").hidden = true; $("riskBody").hidden = false;
  const oneIn = p => !p.nBad ? `not once in ${n} years` : n / p.nBad < 1.5 ? `in most years (${p.nBad} of ${n})` : `about 1 year in ${Math.round(n / p.nBad)}`;
  const bigTxt = p => !p.nBad ? "Rare" : n / p.nBad < 1.5 ? "Most years" : `1 year in ${Math.round(n / p.nBad)}`;
  $("kpis").innerHTML = P.map(p => {
    const t = trendText(p);
    return `<div class="card kpi" style="--c:var(${p.color})"><div class="kh"><h3><span aria-hidden="true">${p.icon}</span> ${p.name}</h3><span class="lvl lvl-${p.level}">${p.level} risk</span></div>
      <p class="big">${bigTxt(p)}</p><p>${esc(p.badTxt(p.nBad, n))}</p>
      <p class="trend ${t.sig === "clear trend" ? (t.worse ? "up" : "down") : ""}" title="${esc(t.txt)}">${t.word}</p>
      <div class="spark" data-id="${p.id}"><svg></svg></div>
      <p class="tip"><b>What helps:</b> ${esc(p.tip)}</p></div>`;
  }).join("");
  for (const p of P) spark($("kpis").querySelector(`[data-id=${p.id}] svg`), p);
  $("tabs").innerHTML = P.map((p, i) => `<button class="tab" role="tab" aria-selected="${i === 0}" data-i="${i}">${p.icon} ${p.name}</button>`).join("");
  $("tabs").onclick = e => { const b = e.target.closest(".tab"); if (!b) return; [...$("tabs").children].forEach(x => x.setAttribute("aria-selected", x === b)); showMain(P[+b.dataset.i]); };
  showMain(P[0]);
  /* headline in plain words */
  const top = [...P].sort((a, b) => b.share - a.share)[0], worsening = P.filter(p => { const t = trendText(p); return t.sig === "clear trend" && t.worse; });
  let h = top.nBad ? `For ${esc(c.name.toLowerCase())} at ${esc(S.label)}, the biggest weather danger is <b style="color:var(${top.color})">${top.name.toLowerCase()}</b>: it hit hard ${oneIn(top).replace(` of ${n})`, ")").replace("(", "(").replace(/\(\d+\)/, m => `(${top.nBad} of the last ${n} years)`)}.`
    : `Good news: for ${esc(c.name.toLowerCase())} at ${esc(S.label)}, none of these weather dangers hit hard in the last ${n} years.`;
  h += worsening.length ? ` <b>${worsening.map(p => p.name).join(" and ")}</b> ${worsening.length > 1 ? "are" : "is"} getting worse here.` : " None of them is clearly getting worse.";
  $("headline").innerHTML = h;
  /* mission summary: chance that at least one danger hits hard in a given year (from the actual record) */
  const anyBad = S.years.filter((y, i) => P.some(p => p.dir === "below" ? p.vals[i] < p.bad : p.vals[i] >= p.bad)).length, pct = Math.round(100 * anyBad / n);
  $("mission").hidden = false; $("gPct").textContent = pct + "%";
  $("gArc").setAttribute("stroke", pct >= 40 ? "#ff6b4a" : pct >= 20 ? "#ffb547" : "#5be39a");
  requestAnimationFrame(() => $("gArc").setAttribute("stroke-dasharray", `${(527.8 * pct / 100).toFixed(1)} 528`));
  $("mStats").innerHTML = [["Farm", S.label], ["Crop", c.name], ["Field", S.field ? f1(S.acres) + " acres" : "Pin location"], ["Years checked", `${S.years[0]}–${S.years.at(-1)}`],
    ["Biggest danger", top.nBad ? top.name : "None"], ["Getting worse", worsening.length ? worsening.map(p => p.name).join(", ") : "Nothing clear"]]
    .map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join("");
  $("riskNote").textContent = c.group === "fruit"
    ? `How we judge frost: buds wake up faster in a warm spring, so an early warm spell followed by a freeze counts as dangerous. Usual full bloom here: about ${dLabel(Math.round(RL.quantile(S.years.map(y => RL.estimateBloomDOY(S.D, y, c, S.scale) ?? 181), 0.5)))}` +
      (S.userBloom != null ? ` (set from your bloom date, ${dLabel(S.userBloom)}).` : ". If your trees usually bloom on another date, add it under More options.") + (S.off ? ` Your orchard is set ${S.off} °F colder than the area on frosty nights.` : "") +
      " "
    : `We assume planting around ${dLabel(S.plant)}. Add your own planting date under More options.`;
}
function sparkPlanHook() { renderPlan(); }
function spark(svg, p) {
  const draw = () => { const W = svg.clientWidth || 200, H = svg.clientHeight || 54, n = p.vals.length, mx = Math.max(...p.vals.map(Math.abs), 1e-9), bw = W / n;
    const base = p.vals.some(v => v < 0) ? H / 2 : H;
    svg.innerHTML = p.vals.map((v, i) => { const h = Math.abs(v) / mx * (base === H ? H - 2 : H / 2 - 2), y = v >= 0 ? base - h : base;
      return `<rect x="${(i * bw + .5).toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(1, bw - 1).toFixed(1)}" height="${Math.max(.5, h).toFixed(1)}" fill="var(${p.color})" opacity="${(p.dir === "below" ? v < p.bad : v >= p.bad) ? 1 : .32}"/>`; }).join("") +
      (base !== H ? `<line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="var(--line)"/>` : ""); };
  draw(); new ResizeObserver(draw).observe(svg);
}
const mainSvg = $("mainFig").querySelector("svg");
const mainRO = new ResizeObserver(() => current && drawMain(current)); mainRO.observe(mainSvg);
function showMain(p) { current = p; drawMain(p);
  const half = Math.floor(p.vals.length / 2), a = RL.mean(p.vals.slice(0, half)), b = RL.mean(p.vals.slice(half));
  $("mainLegend").innerHTML = `<span style="--c:var(${p.color})"><i></i>${esc(p.desc)}. Bright bars = bad years.</span><span style="--c:var(--wheat)"><i style="height:2px"></i>Bad-year line</span><span style="--c:var(--ink)"><i style="height:2px"></i>Long-term direction</span>` +
    `<span>${S.years[0]}–${S.years[half - 1]} average <b class="num">${p.fmt(a)}</b> → ${S.years[half]}–${S.years.at(-1)} average <b class="num">${p.fmt(b)}</b></span>`; }
function drawMain(p) {
  const svg = mainSvg, W = svg.clientWidth, H = svg.clientHeight; if (!W) return;
  const narrow = W < 520, m = { l: narrow ? 34 : 48, r: 10, t: 22, b: 26 }, iw = W - m.l - m.r, ih = H - m.t - m.b, n = p.vals.length;
  let lo = Math.min(0, ...p.vals), hi = Math.max(...p.vals, p.bad * 1.1); if (hi === lo) hi = lo + 1; const pad = (hi - lo) * .08; hi += pad; if (lo < 0) lo -= pad;
  const x = i => m.l + (i + .5) * iw / n, y = v => m.t + (hi - v) / (hi - lo) * ih, bw = Math.max(1, iw / n - (narrow ? 1 : 2));
  const ticks = niceTicks(lo, hi, narrow ? 4 : 5);
  let s = ticks.map(t => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}" stroke="var(--line)"/><text x="${m.l - 6}" y="${y(t) + 4}" text-anchor="end" font-size="12" fill="var(--muted)">${fmtTick(t)}</text>`).join("");
  const order = p.vals.map((v, i) => [p.dir === "below" ? -v : v, i]).sort((a, b) => b[0] - a[0]).slice(0, 3).map(o => o[1]);
  s += p.vals.map((v, i) => `<rect x="${x(i) - bw / 2}" y="${Math.min(y(v), y(0))}" width="${bw}" height="${Math.max(1, Math.abs(y(v) - y(0)))}" rx="1.5" fill="var(${p.color})" opacity="${(p.dir === "below" ? v < p.bad : v >= p.bad) ? 1 : .35}"><title>${S.years[i]}: ${p.fmt(v)} ${p.unit}</title></rect>`).join("");
  s += order.map(i => { const v = p.vals[i], ty = v >= 0 ? y(v) - 6 : y(v) + 14; return `<text x="${x(i)}" y="${Math.max(12, Math.min(H - m.b - 2, ty))}" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ink)">${S.years[i]}</text>`; }).join("");
  s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(p.bad)}" y2="${y(p.bad)}" stroke="var(--wheat)" stroke-width="1.5" stroke-dasharray="3 4"/><text x="${W - m.r}" y="${y(p.bad) - 6}" text-anchor="end" font-size="12" font-weight="700" fill="var(--wheat)">bad year</text>`;
  const f = p.fit, yA = f.a + f.b * S.years[0], yB = f.a + f.b * S.years.at(-1);
  s += `<line x1="${x(0)}" x2="${x(n - 1)}" y1="${y(yA)}" y2="${y(yB)}" stroke="var(--ink)" stroke-width="2" stroke-dasharray="6 4"/>`;
  const step = narrow ? 10 : 5;
  s += S.years.map((yr, i) => yr % step === 0 ? `<text x="${x(i)}" y="${H - 6}" text-anchor="middle" font-size="12" fill="var(--muted)">${narrow ? "’" + String(yr).slice(2) : yr}</text>` : "").join("");
  svg.innerHTML = s;
}
function niceTicks(lo, hi, k) { const span = hi - lo, st = Math.pow(10, Math.floor(Math.log10(span / k))), e = span / k / st, step = st * (e >= 5 ? 5 : e >= 2 ? 2 : 1), out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(6)); return out; }
const fmtTick = t => Math.abs(t) >= 100 ? f0(t) : Math.abs(t) >= 10 ? f0(t) : (+t.toFixed(2)).toString();

/* ---------- policy designer ---------- */
const IDXDEF = {
  frostKill: { label: "Frost damage to blossoms (%)", dir: "above", win: false, thr: false, fmt: f0, unit: "%" },
  bloomMin: { label: "Coldest night around bloom (°F)", dir: "below", win: false, thr: false, fmt: f1, unit: "°F" },
  frostAfterPlant: { label: "Freezing nights after planting", dir: "above", win: false, thr: false, fmt: f1, unit: "nights" },
  rain: { label: "Too little rain (inches)", dir: "below", win: true, thr: false, fmt: f2, unit: "in" },
  water: { label: "Dry season: rain minus crop water use (in)", dir: "below", win: true, thr: false, fmt: f2, unit: "in" },
  hot: { label: "Very hot days", dir: "above", win: true, thr: true, fmt: f1, unit: "days" },
  wet3: { label: "Heavy rain in 3 days (inches)", dir: "above", win: true, thr: false, fmt: f2, unit: "in" }
};
const pdEls = ["pIdx", "pM1", "pM2", "pThr", "pTrig", "pExit", "pLim", "pAc", "pLoad", "pTrend"].reduce((o, k) => (o[k] = $(k), o), {});
for (const k of ["pM1", "pM2"]) pdEls[k].innerHTML = MON.map((m, i) => `<option value="${i + 1}">${m}</option>`).join("");
function setupPolicy() {
  const c = C[S.crop]; $("pdEmpty").hidden = true; $("pdBody").hidden = false;
  const keys = c.group === "fruit" ? ["frostKill", "bloomMin", "water", "rain", "hot", "wet3"] : ["water", "rain", "hot", "frostAfterPlant", "wet3"];
  pdEls.pIdx.innerHTML = keys.map(k => `<option value="${k}">${IDXDEF[k].label}</option>`).join("");
  pdEls.pIdx.value = keys[0]; suggest();
}
function idxOpt(k) { const c = C[S.crop];
  return { crop: c, scale: S.scale, off: S.off, plant: S.plant, m1: +pdEls.pM1.value, m2: +pdEls.pM2.value, thr: +pdEls.pThr.value || (c.heat && c.heat.f) }; }
function suggest() {
  const k = pdEls.pIdx.value, d = IDXDEF[k], c = C[S.crop];
  const win = k === "hot" ? c.heat.months : k === "wet3" ? c.wet.months : c.dry.months;
  pdEls.pM1.value = win[0]; pdEls.pM2.value = win[1]; pdEls.pThr.value = c.heat.f;
  $("pWin").hidden = !d.win; $("pThrL").hidden = !d.thr;
  const v = RL.series(S.D, S.years, k, idxOpt(k));
  let trig, exit;
  if (k === "frostKill") { trig = 30; exit = 80; }
  else if (d.dir === "below") { trig = RL.quantile(v, 0.2); exit = Math.min(...v); }
  else { trig = RL.quantile(v, 0.8); exit = Math.max(...v); }
  if (Math.abs(exit - trig) < 1e-6) exit = d.dir === "below" ? trig - 1 : trig + 1;
  const r = x => k === "hot" || k === "frostAfterPlant" || k === "frostKill" ? Math.round(x) : +x.toFixed(2);
  pdEls.pTrig.value = r(trig); pdEls.pExit.value = r(exit);
  $("pTrigL").textContent = `Starts paying when ${d.dir === "below" ? "below" : "above"}`;
  price();
}
let pT = null;
for (const k of ["pM1", "pM2", "pThr", "pTrig", "pExit", "pLim", "pAc", "pLoad", "pTrend"]) pdEls[k].addEventListener("input", () => { clearTimeout(pT); pT = setTimeout(price, 120); });
pdEls.pIdx.addEventListener("change", suggest); $("pReset").addEventListener("click", suggest);
$("pdForm").addEventListener("submit", e => e.preventDefault());
const pSvg = $("pFig").querySelector("svg"); let pLast = null;
new ResizeObserver(() => pLast && drawPay(pLast)).observe(pSvg);
function price() {
  if (!S.D) return; const k = pdEls.pIdx.value, d = IDXDEF[k];
  const vals = RL.series(S.D, S.years, k, idxOpt(k)), lim = Math.max(0, +pdEls.pLim.value || 0), ac = Math.max(0, +pdEls.pAc.value || 0);
  const r = RL.priceBurn(S.years, vals, { trigger: +pdEls.pTrig.value, exit: +pdEls.pExit.value, limit: lim, dir: d.dir, detrend: pdEls.pTrend.checked, load: Math.max(0, +pdEls.pLoad.value || 0) });
  const paid = r.pay.map((v, i) => [v, S.years[i]]).filter(o => o[0] > 0), worstYr = paid.length ? paid.sort((a, b) => b[0] - a[0])[0][1] : null;
  $("pPrem").textContent = money(r.premium); $("pPremUnit").textContent = `per acre · ${money(r.premium * ac)} for ${f0(ac)} acres`;
  const everyN = paid.length ? Math.max(1, Math.round(S.years.length / paid.length)) : 0;
  $("pSummary").innerHTML = paid.length
    ? `Cover that pays up to <b>${money(lim)} an acre</b> when ${esc(d.label.replace(/ \(.*\)$/, "").toLowerCase())} gets bad would cost about <b>${money(r.premium)} an acre per year</b>. Looking back over ${S.years.length} years, it would have paid out in <b>${paid.length}</b> of them (about 1 year in ${everyN}); the biggest payout was ${money(r.worst)} an acre, in ${worstYr}.`
    : `This setup would never have paid in ${S.years.length} years. Open the expert settings and move the "pays when" level closer to a normal year.`;
  $("pStats").innerHTML = [[money(r.el), "average payout per acre per year", "Fair cost before any insurer margin. 90% range: " + money(r.lo) + "–" + money(r.hi) + "."],
    [f0(100 * r.freq) + "%", "of years it pays", "How often you would have received money."], [money(r.worst), "biggest payout per acre", "What the worst year would have paid."]]
    .map(([a, b, c]) => `<div title="${esc(c)}"><b class="num">${a}</b><span>${b}</span></div>`).join("");
  pLast = { r, lim }; drawPay(pLast);
}
function drawPay({ r, lim }) {
  const svg = pSvg, W = svg.clientWidth, H = svg.clientHeight; if (!W) return;
  const narrow = W < 520, m = { l: narrow ? 40 : 56, r: 8, t: 14, b: 24 }, iw = W - m.l - m.r, ih = H - m.t - m.b, n = r.pay.length, hi = Math.max(lim, 1);
  const x = i => m.l + (i + .5) * iw / n, y = v => m.t + (1 - v / hi) * ih, bw = Math.max(1, iw / n - 2);
  let s = [0, .5, 1].map(f => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(hi * f)}" y2="${y(hi * f)}" stroke="var(--line)"/><text x="${m.l - 6}" y="${y(hi * f) + 4}" text-anchor="end" font-size="12" fill="var(--muted)">${money(hi * f)}</text>`).join("");
  s += r.pay.map((v, i) => `<rect x="${x(i) - bw / 2}" y="${y(v)}" width="${bw}" height="${Math.max(0, y(0) - y(v))}" rx="1.5" fill="var(--field)"><title>${S.years[i]}: ${money(v)}/acre</title></rect>`).join("");
  s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(r.el)}" y2="${y(r.el)}" stroke="var(--wheat)" stroke-width="2"/><text x="${W - m.r}" y="${y(r.el) - 6}" text-anchor="end" font-size="12" font-weight="700" fill="var(--wheat)">average ${money(r.el)}</text>`;
  s += S.years.map((yr, i) => yr % (narrow ? 10 : 5) === 0 ? `<text x="${x(i)}" y="${H - 5}" text-anchor="middle" font-size="12" fill="var(--muted)">${yr}</text>` : "").join("");
  svg.innerHTML = s;
}

/* ---------- aid finder ---------- */
const aidIds = ["aAnnual", "aFruit", "aLive", "aGraze", "aBees", "aRev", "aPol", "aLoss", "aDate"];
for (const id of aidIds) $(id).addEventListener("input", renderAid);
$("aidForm").addEventListener("submit", e => e.preventDefault());
function renderAid() {
  const f = { annual: $("aAnnual").checked, fruit: $("aFruit").checked, livestock: $("aLive").checked, grazing: $("aGraze").checked, bees: $("aBees").checked,
    revenue: Math.max(0, +$("aRev").value || 0), hasPolicy: $("aPol").value, loss: $("aLoss").value, date: $("aDate").value };
  const list = window.PROGRAMS.filter(p => p.match(f) && (!p.need || p.need(f)));
  if (f.loss) list.sort((a, b) => (a.when === "after" ? 0 : 1) - (b.when === "after" ? 0 : 1));
  let html = "";
  if (f.loss && f.date) {
    const t0 = Date.parse(f.date + "T12:00:00"), now = Date.parse(todayStr() + "T12:00:00");
    const rows = window.LOSS_CLOCK.filter(r => r.for(f)).map(r => { const due = new Date(t0 + r.days * 864e5), left = Math.round((due - now) / 864e5);
      return `<tr><td>${esc(r.label)}</td><td class="num">${due.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</td><td class="num" style="color:${left < 0 ? "var(--heat)" : left <= 7 ? "var(--wheat)" : "var(--field)"}">${left < 0 ? "passed " + -left + " d ago" : left + " days left"}</td></tr>`; }).join("");
    if (rows) html += `<div class="card clock"><h3>Deadline clock from ${esc(f.date)}</h3><table class="stack" style="margin-top:8px"><thead><tr><th>Step</th><th>Due</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="small" style="margin-top:8px">If a deadline has passed, still contact your FSA office or agent — late-filed notices are sometimes accepted with documentation.</p></div>`;
  }
  html += list.map(p => `<article class="card prog ${p.when}"><h3><a href="${p.link}">${esc(p.name)}</a><span class="tag">${p.when === "before" ? "Sign up before the season" : "After a loss"}</span></h3>
    <p class="ag">${esc(p.agency)}</p><p>${esc(p.why)}</p><ul>${p.facts.map(x => `<li>${esc(x)}</li>`).join("")}</ul><p class="small" style="margin-top:8px"><a href="${p.link}">${esc(p.linkText)} →</a></p></article>`).join("");
  if (!list.length) html += `<p class="empty">Tick at least one thing you produce.</p>`;
  $("aidOut").innerHTML = html;
}
renderAid();

/* ---------- loss evidence ---------- */
function setupEvidence() {
  $("evEmpty").hidden = true; $("evBody").hidden = false;
  const last = S.D.date[S.D.n - 1]; $("evDate").max = last; $("evDate").min = S.D.date[3];
  if (!$("evDate").value || $("evDate").value > last) $("evDate").value = last;
  $("evOut").innerHTML = '<p class="small">Choose a date and build the report.</p>';
}
$("evForm").addEventListener("submit", e => {
  e.preventDefault(); if (!S.D) return; const d = $("evDate").value, E = RL.evidence(S.D, d, 3);
  if (!E) { $("evOut").innerHTML = '<p class="small">No weather record for that date at this point yet.</p>'; return; }
  const N = E.hist.length + 1, c = C[S.crop];
  const rk = (r, word) => r.beyond === 0 ? `the ${word} in all ${N} years on record for this week` : `${word === "coldest" ? "colder" : word === "hottest" ? "hotter" : "wetter"} than ${N - 1 - r.beyond} of the other ${N - 1} years (only ${r.beyond} ${r.beyond === 1 ? "was" : "were"} more extreme)`;
  const coldDay = E.days.reduce((a, b) => (b.lo < a.lo ? b : a)), hotDay = E.days.reduce((a, b) => (b.hi > a.hi ? b : a));
  let stage = "";
  if (c.group === "fruit") { const so = RL.stageOnDate(S.D, coldDay.date, c, S.scale);
    if (so) { const st = so.stage;
      stage = st ? `\nModelled bud stage on ${coldDay.date}: ${st[1]} (${f0(so.gdd)} growing degree-days since Mar 1; 10% bud kill at ${st[2]} °F, 90% at ${st[3]} °F). Estimated bud kill that night: ${f0(100 * RL.budKill(coldDay.lo - S.off, st[2], st[3]))}%${S.off ? ` (with the orchard ${S.off} °F colder than the grid)` : ""}.`
        : `\nModelled bud stage on ${coldDay.date}: outside the frost-sensitive window (${f0(so.gdd)} growing degree-days since Mar 1).`; } }
  const txt = `WEATHER EVIDENCE — ${S.label} (${S.lat.toFixed(3)}°, ${S.lon.toFixed(3)}°)
Event window: ${E.days[0].date} to ${E.days.at(-1).date} (${d} ± 3 days)

Lowest temperature: ${f1(coldDay.lo)} °F on ${coldDay.date} — ${rk(E.coldRank, "coldest")}. Normal low for this week ≈ ${f1(E.normLo)} °F.
Highest temperature: ${f1(hotDay.hi)} °F on ${hotDay.date} — ${rk(E.hotRank, "hottest")}. Normal high ≈ ${f1(E.normHi)} °F.
Rainfall, 7 days: ${f2(E.ev.p)} in — ${rk(E.wetRank, "wettest")}. Normal ≈ ${f2(E.normP)} in.${stage}

Source: ECMWF ERA5 / ERA5-Land reanalysis via Open-Meteo historical weather API, grid elevation ${f0(S.D.elev * 3.281)} ft; compared with the same calendar week in ${S.D.date[0].slice(0, 4)}–${S.D.date.at(-1).slice(0, 4)}.
Prepared with Rootline on ${todayStr()}. Reanalysis is a modelled grid value; pair it with nearby NOAA station records, photos and field notes.`;
  $("evOut").innerHTML = `<h3>Report for ${esc(d)}</h3><pre id="evTxt">${esc(txt)}</pre><button class="btn ghost" type="button" id="evCopy">Copy report</button>
    <table class="stack" style="margin-top:14px"><thead><tr><th>Date</th><th class="r">Low °F</th><th class="r">High °F</th><th class="r">Rain in</th></tr></thead><tbody>
    ${E.days.map(x => `<tr><td class="num">${x.date}</td><td class="r num">${f1(x.lo)}</td><td class="r num">${f1(x.hi)}</td><td class="r num">${f2(x.p)}</td></tr>`).join("")}</tbody></table>`;
  $("evCopy").onclick = async () => { try { await navigator.clipboard.writeText(txt); $("evCopy").textContent = "Copied"; } catch (e) { $("evCopy").textContent = "Select the text above to copy"; } };
});

/* ---------- header goes solid after the hero ---------- */
const topEl = document.querySelector(".top"), onScroll = () => topEl.classList.toggle("solid", scrollY > 60);
addEventListener("scroll", onScroll, { passive: true }); onScroll();

/* ---------- mission clock ---------- */
const tick = () => { const d = new Date(); $("utc").textContent = d.toISOString().slice(11, 19) + " UTC"; };
tick(); setInterval(tick, 1000);

/* ---------- restore last farm ---------- */
try { const fp = store.get("field"); if (map && Array.isArray(fp) && fp.length >= 3) showField(fp, false); } catch (e) {}
const last = store.get("last");
if (last && isFinite(last.lat)) {
  setPoint(last.lat, last.lon, last.label, { fly: false }); if (map) map.setView([last.lat, last.lon], 14);
  if (C[last.crop]) pickCrop(last.crop); $("bloom").value = last.bloom || ""; $("off").value = last.off || 0; $("farmName").value = last.name || "";
  $("welcome").hidden = false; $("welcomeTxt").textContent = `Welcome back. Opening ${last.name || last.label}…`;
  setTimeout(() => analyse(), 400);
}
$("newFarm").addEventListener("click", () => { store.set("last", null); if (S.field) clearField(); $("welcome").hidden = true; $("place").value = ""; $("farmName").value = ""; S.lat = S.lon = null; updateSteps(); $("place").focus(); msg("Find your new farm."); });
updateSteps(); if (!last || !C[last.crop]) pickCrop(cropSel.value || "apple");
}
