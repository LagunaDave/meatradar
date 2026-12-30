// Pulls Shopify product feeds and writes data.json. Run every 12 hours: node scripts/pull_prices.mjs
// Requires Node 18+. Sellers come from scripts/sellers.json. Rows it cannot weigh or classify are skipped, never guessed.
import fs from "node:fs";
const sellers = JSON.parse(fs.readFileSync(new URL("./sellers.json", import.meta.url)));
const OZ = 0.0625;
export function parseWeightLb(title, variantTitle, grams) {
  const text = `${title} ${variantTitle || ""}`.toLowerCase();
  const pack = text.match(/(\d+)\s*(?:pack|pk|ct|count|x)\b/);
  const each = text.match(/(\d+(?:\.\d+)?)\s*(?:-|\s)?(oz|ounce|lb|pound)s?\b/);
  if (each) {
    const q = parseFloat(each[1]) * (each[2].startsWith("o") ? OZ : 1);
    const n = pack && !/\b(total)\b/.test(text) ? parseInt(pack[1], 10) : 1;
    return { lb: +(q * n).toFixed(3), est: false };
  }
  if (grams && grams > 0) return { lb: +(grams / 453.592).toFixed(3), est: true };
  return { lb: null, est: false };
}
const CUTS = [["filet mignon", /filet|tenderloin steak/], ["ribeye", /rib-?eye|ribeye/], ["brisket", /brisket/], ["ground beef", /ground (beef|wagyu)|burger/], ["pork chop", /pork chop/], ["bacon", /bacon/], ["sausage", /sausage|bratwurst/], ["crab", /crab/], ["lobster", /lobster/], ["salmon", /salmon/], ["shrimp", /shrimp/], ["gift box", /gift|box|bundle|sampler|collection/]];
const NONFOOD = /\b(hat|shirt|tee|hoodie|apron|gift card|knife|grill|cooler|mug|sticker|book|cap)\b/;
export function classify(title, tags = [], productType = "") {
  const t = `${title} ${productType} ${tags.join(" ")}`.toLowerCase();
  if (NONFOOD.test(t)) return null;
  const hit = CUTS.find(([, re]) => re.test(t));
  if (!hit) return null;
  let grade = "Not stated";
  if (/wagyu|kobe|a5/.test(t)) grade = "Wagyu"; else if (/\bprime\b/.test(t)) grade = "Prime"; else if (/\bchoice\b/.test(t)) grade = "Choice"; else if (/\bselect\b/.test(t)) grade = "Select";
  const seafood = /crab|lobster|salmon|shrimp|fish|scallop|oyster|cod/.test(t);
  if (seafood) grade = /farm/.test(t) ? "Farmed" : "Wild";
  const gift = hit[0] === "gift box";
  return { cut: hit[0], protein: gift ? "gift" : seafood ? "seafood" : /bison|buffalo/.test(t) ? "bison" : "beef", grade: gift ? "Gift set" : grade, fz: /fresh/.test(t) ? "Fresh" : /snack stick|jerky/.test(t) ? "Shelf stable" : "Frozen" };
}
async function pullSeller(key, s, log) {
  const out = [];
  for (let page = 1; page <= 10; page++) {
    const res = await fetch(`${s.url}/products.json?limit=250&page=${page}`, { headers: { "user-agent": "MeatRadarBot/1.0 (+https://meatradar.com)" } });
    if (!res.ok) { log.push(`${key}: HTTP ${res.status} on page ${page}`); break; }
    const { products } = await res.json();
    if (!products?.length) break;
    for (const p of products) {
      const c = classify(p.title, p.tags || (p.tags ? String(p.tags).split(",") : []), p.product_type);
      if (!c) continue;
      for (const v of p.variants) {
        const w = parseWeightLb(p.title, v.title, v.grams);
        const price = parseFloat(v.price);
        if (!price) continue;
        out.push({ s: key, t: v.title && v.title !== "Default Title" ? `${p.title}, ${v.title}` : p.title, ...c, price, lb: w.lb, est: w.est || undefined, in: v.available !== false, url: `${s.url}/products/${p.handle}`, gift: c.protein === "gift" ? { who: ["steak"], mode: "One time" } : undefined });
      }
    }
  }
  return out;
}
if (process.argv[1] && process.argv[1].endsWith("pull_prices.mjs")) {
  const log = [], products = [];
  for (const [key, s] of Object.entries(sellers.sellers)) {
    try { products.push(...await pullSeller(key, s, log)); } catch (e) { log.push(`${key}: ${e.message}`); }
  }
  const prev = JSON.parse(fs.readFileSync("data/data.json", "utf8"));
  const next = { collected: new Date().toISOString(), sellers: sellers.sellers, products, monthly: prev.monthly, log };
  if (products.length < 20) { console.error("Too few products pulled, keeping old data.json", log); process.exit(1); }
  fs.writeFileSync("data/data.json", JSON.stringify(next));
  console.log(`Wrote ${products.length} products. ${log.length} issues.`); log.forEach(l => console.log(l));
}
// retrigger 19:20
