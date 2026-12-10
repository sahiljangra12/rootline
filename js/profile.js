/* Rootline personal plan — combines the farmer's own profile with this week's forecast decisions
 * and the long-term weather risk to produce suggestions written for that farm.
 * Program facts checked Dec 2026 on fsa.usda.gov, rma.usda.gov and nrcs.usda.gov. */
(function (root) {
  const L = {
    eqip: "https://www.nrcs.usda.gov/programs/environmental-quality-incentives-program",
    micro: "https://www.rma.usda.gov/policy-procedure/general-policies/whole-farm-revenue-protection",
    nap: "https://www.fsa.usda.gov/resources/disaster-recovery/noninsured-disaster-assistance-program-nap",
    agent: "https://old.rma.usda.gov/en/Information-Tools/Agent-Locator",
    microloan: "https://www.fsa.usda.gov/resources/farm-loan-programs/microloans",
    begin: "https://www.fsa.usda.gov/resources/beginning-farmers-and-ranchers-loans",
    prf: "https://www.rma.usda.gov/Policy-and-Procedure/Insurance-Plans/Pasture-Rangeland-Forage",
    disaster: "https://www.fsa.usda.gov/resources/programs/disaster-assistance-programs"
  };
  const ENTERPRISES = [["trees", "Fruit trees"], ["berries", "Berries & vines"], ["veg", "Vegetables"], ["grain", "Grain & row crops"], ["hay", "Hay & pasture"],
    ["livestock", "Cattle, sheep or goats"], ["poultry", "Poultry"], ["bees", "Honeybees"], ["nursery", "Nursery or greenhouse"]];
  const WORRIES = [["frost", "Frost"], ["drought", "Drought"], ["heat", "Heat"], ["rain", "Heavy rain"], ["prices", "Low prices"], ["pests", "Pests & disease"], ["labor", "Finding labor"], ["paper", "Paperwork"]];
  const FIELDS = ["ent", "acres", "irr", "prot", "soil", "ins", "sales", "years", "sell", "worry"];
  function completeness(p) { let n = 0; for (const k of FIELDS) { const v = p[k]; if (Array.isArray(v) ? v.length : v !== undefined && v !== "" && v !== null) n++; } return Math.round(100 * n / FIELDS.length); }

  /* p: profile; ctx: { crop, cropGroup, perils: [{id,name,level,nBad,n,trend}], week: rows from TODAY.decide, days: forecast days, dayLabel(i) } */
  function suggest(p, ctx) {
    const out = [], has = k => (p.ent || []).includes(k), worry = k => (p.worry || []).includes(k);
    const fruit = ctx.cropGroup === "fruit" || has("trees") || has("berries"), veg = has("veg") || /vegetable/i.test(ctx.crop), diversified = (p.ent || []).length >= 2;
    const lvl = id => (ctx.perils || []).find(x => x.id === id);
    const add = (when, pri, title, why, todo, link, linkText) => out.push({ when, pri, title, why, todo, link, linkText });
    const W = id => (ctx.week || []).find(r => r.id === id);
    const first = (id, states) => { const r = W(id); if (!r) return null; const k = r.cells.findIndex(c => states.includes(c.s)); return k < 0 || k > 4 ? null : { k, c: r.cells[k] }; };
    const protName = { wind: "wind machine", sprinkler: "overhead sprinklers", covers: "row covers", heaters: "orchard heaters" }[p.prot];

    /* ---- this week ---- */
    const fr = first("frost", ["bad", "warn"]);
    if (fr) {
      const night = fr.k === 0 ? "tonight" : ctx.dayLabel(fr.k) + " night";
      if (protName) add("week", 1, `Get your ${protName} ready for ${night}`, fr.c.why, `Check fuel, power and water today; start it before the temperature reaches the danger point.`);
      else if (fruit || veg) add("week", 1, `Cold ${night}: protect what you can`, fr.c.why, veg ? "Cover seedlings and tender plants with row cover before dark." : "Note which blocks sit in low spots; those get coldest first.");
      else add("week", 2, `Freeze ${night}`, fr.c.why, "Drain hoses and lines; keep livestock water open.");
    }
    const wa = first("water", ["bad", "warn"]);
    if (wa) {
      if (p.irr === "none") add("week", 1, "Crops are getting dry and you have no irrigation", wa.c.why, "Mulch around high-value plants and hand-water seedlings first. See the irrigation tip below for help with costs.");
      else add("week", 1, p.irr === "some" ? "Irrigate your highest-value blocks first" : "Time to irrigate", wa.c.why, "Water early in the morning to lose less to evaporation.");
    }
    const sp = first("spray", ["good"]);
    if (p.spray && sp) add("week", 2, `Best day to spray: ${sp.k === 0 ? "today" : ctx.dayLabel(sp.k)} ${sp.c.t}`, sp.c.why, "Check the product label for rain-free time and re-entry rules.");
    else if (p.spray && !sp) add("week", 2, "No good spray window in the next 5 days", "Wind, rain or cold rule out spraying on most days.", "Plan spraying for next week, or use products with shorter rain-free times.");
    const fe = first("fert", ["bad"]);
    if (fe && (has("grain") || veg || has("hay") || has("livestock"))) add("week", 1, `Hold fertilizer and manure before ${ctx.dayLabel(fe.k)}`, fe.c.why, has("livestock") ? "Keep manure stored until after the rain; check lagoon and pile covers." : "Wait until after the heavy rain passes.");
    const he = first("heat", ["bad", "warn"]);
    if (he && (p.crew || has("livestock") || has("poultry"))) add("week", 1, `Heat ${he.k === 0 ? "today" : ctx.dayLabel(he.k)}: plan for your ${p.crew ? "crew" : "animals"}`, he.c.why, p.crew ? "Start work at dawn, set up shade and cool water, and pair new workers up." : "Check fans, water lines and shade for animals.");
    const dr = first("dry", ["good"]);
    if (dr && has("hay")) add("week", 2, `Hay window: ${ctx.dayLabel(dr.k)}`, dr.c.why, "Cut in the morning after dew dries.");

    /* ---- this season (long-term risk) ---- */
    const f = lvl("frost"), d = lvl("dry"), h = lvl("heat"), r = lvl("wet");
    if (f && f.level !== "Low" && fruit && !protName) add("season", 1, "Protect your blossoms from frost", `On your farm, frost hit hard ${f.oneIn}${f.trend ? " and it is getting worse" : ""}. You have no frost protection.`, "Ask your county extension fruit specialist about wind machines or overhead sprinklers for your lowest, coldest blocks, and pick later-blooming varieties when you replant.");
    if (d && d.level !== "Low" && p.irr !== "all") add("season", 1, "Plan for dry years", `Dry growing seasons came ${d.oneIn} at your location${d.trend ? ", and it's getting drier" : ""}.`, "Drip irrigation on your most valuable crop is usually the best place to start. USDA NRCS (the EQIP program) can share the cost of irrigation, soil-moisture and high-tunnel practices.", L.eqip, "EQIP at NRCS");
    if (r && r.level !== "Low" && p.soil && p.soil !== "good") add("season", 2, "Heavy rain + wet soil is costing you", `Heavy downpours came ${r.oneIn}, and you said your ground ${p.soil === "often" ? "is often" : "is sometimes"} waterlogged.`, "Cover crops and grass waterways hold soil and let fields dry faster. NRCS EQIP can help pay for both.", L.eqip, "EQIP at NRCS");
    if (h && h.level !== "Low" && veg) add("season", 2, "Heat is hurting your vegetables", `Very hot spells came ${h.oneIn} at your farm${h.trend ? ", and they are increasing" : ""}.`, "Shade cloth, heat-tolerant varieties and earlier planting help. A high tunnel (hoop house) also extends the season, and NRCS EQIP covers part of the cost.", L.eqip, "EQIP at NRCS");
    if (worry("pests")) add("season", 3, "Pests and disease", "You said pests and disease worry you most.", "Your county extension office runs free integrated pest management (IPM) alerts tied to local weather. Use the spray row in This week to time applications.");

    /* ---- protect your income ---- */
    const top = (ctx.perils || []).slice().sort((a, b) => b.share - a.share)[0];
    if (p.ins === "none" || p.ins === "unsure") {
      const sales = +p.sales || 0;
      add("income", 1, p.ins === "none" ? "You have no insurance for a bad year" : "Check what insurance you have", top ? `Your biggest weather risk here is ${top.name.toLowerCase()}, which hit hard ${top.oneIn}.` : "Bad weather years happen on every farm.",
        sales && sales <= 350000 ? `With about $${sales.toLocaleString()} in yearly sales, the Micro Farm policy can cover your whole farm's revenue on one policy. Ask a crop insurance agent before the sales closing date.`
          : diversified ? "You grow several things, so Whole-Farm Revenue Protection can cover them all on one policy." : "Ask a crop insurance agent whether your crop has a policy in your county.", L.micro, "Micro Farm & WFRP");
      if (fruit || veg || has("nursery")) add("income", 2, "Crops without their own policy can still be covered", "Many fruits, vegetables and specialty crops have no federal policy in a given county.", "NAP disaster coverage costs a $325 service fee per crop. Apply before the crop's application closing date. Beginning, limited-resource and veteran farmers can ask for a fee waiver.", L.nap, "NAP at FSA");
    } else if (p.ins === "crop" && diversified) add("income", 2, "Only part of your farm is covered", "You have crop insurance but grow several different things.", "Whole-Farm Revenue Protection or Micro Farm can cover everything together, including crops with no policy of their own.", L.micro, "WFRP & Micro Farm");
    if (worry("prices")) add("income", 2, "Low prices worry you", "Weather is not the only risk to your income.", "Whole-Farm Revenue Protection and Micro Farm insure revenue, so they help when prices fall as well as yields.", L.micro, "WFRP & Micro Farm");
    if (p.organic) add("income", 3, "Insure at organic prices", "You farm organically.", "Ask your agent or FSA office about organic and direct-market price options so a claim reflects what you actually earn.");
    if (has("hay") || has("livestock")) add("income", 3, "Rainfall insurance for pasture and hay", "You run pasture, hay or livestock.", "Pasture, Rangeland, Forage (PRF) insurance pays from a rainfall index, with no field inspection needed.", L.prf, "PRF at RMA");

    /* ---- money and programs for you ---- */
    if (p.years === "new" || p.years === "mid") add("money", 1, "Beginning-farmer support", "You've been farming less than 10 years, which counts as a beginning farmer with USDA.", "FSA Microloans lend up to $50,000 each for operating costs and for land or buildings, with less paperwork. NRCS also pays higher cost-share rates to beginning farmers.", L.microloan, "Microloans at FSA");
    if (p.vet) add("money", 2, "Veteran farmer benefits", "You're a military veteran.", "Veterans can get the NAP service fee waived and pay reduced buy-up premiums. Tell your FSA office when you apply.", L.nap, "NAP at FSA");
    if (p.sell === "direct" || p.sell === "both") add("money", 3, "Direct-market farms fit Micro Farm well", "You sell at farmers' markets, CSAs or to restaurants.", "USDA introduced Micro Farm to serve direct-market and small-scale farms like yours. It covers the whole farm's revenue on one policy.", L.micro, "Micro Farm");
    if (has("livestock") || has("poultry") || has("bees")) add("money", 3, "Disaster help for animals and bees", "You keep animals or bees.", "After a weather loss, LIP covers animal deaths and ELAP covers feed, water hauling and honeybee losses. Deadlines are 30 days (15 for bees), so log losses in your diary the day you see them.", L.disaster, "FSA disaster programs");
    if (worry("paper")) add("money", 3, "Less paperwork stress", "You said paperwork is a worry.", "Use the Farm diary on this page after each job. It records the date and weather automatically, which is the record claims ask for. The Find help section lists your deadlines.");

    const order = { week: 0, season: 1, income: 2, money: 3 };
    return out.sort((a, b) => order[a.when] - order[b.when] || a.pri - b.pri);
  }
  const API = { ENTERPRISES, WORRIES, completeness, suggest };
  root.PROFILE = API; if (typeof module !== "undefined") module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
