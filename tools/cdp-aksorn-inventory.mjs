import { chromium } from "playwright-core";
import fs from "node:fs";

const OUT = "C:\\Users\\Pongo\\aksorn-cdp\\out";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.connectOverCDP("http://localhost:9222");
const ctx = browser.contexts()[0];
let page = ctx.pages().find((p) => p.url().includes("aksorn3d"));
if (!page) {
  page = await ctx.newPage();
  await page.goto("https://aksorn3d.com/app/", { waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {});
}
await page.waitForTimeout(3000);

async function dump(name) {
  const t = await page.evaluate(() => document.body.innerText);
  fs.writeFileSync(OUT + "\\" + name + ".txt", t);
  await page.screenshot({ path: OUT + "\\" + name + ".png" }).catch(() => {});
  console.log(name, "chars:", t.length);
  return t;
}

const fonts = await page.evaluate(() => ({
  loaded: Array.from(document.fonts).map((f) => f.family + "|" + f.status),
  selects: Array.from(document.querySelectorAll("select")).map((s) =>
    Array.from(s.options).map((o) => o.textContent.trim()).slice(0, 80)
  ),
}));
fs.writeFileSync(OUT + "\\fonts.json", JSON.stringify(fonts, null, 1));
console.log("FONTS loaded:", JSON.stringify(fonts.loaded).slice(0, 800));
console.log("SELECTS:", JSON.stringify(fonts.selects).slice(0, 1500));

await dump("step1-import");

async function clickStep(re) {
  const b = page.getByRole("button", { name: re }).first();
  if (await b.count().catch(() => 0)) {
    await b.click({ timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(3000);
    return true;
  }
  return false;
}

console.log("step2 clicked:", await clickStep(/choose|เลือกรูปแบบ/i));
await dump("step2-styles");

// Select first front-lit style card if visible (preview only, no download)
try {
  const clicked = await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll("button"));
    const hit = btns.find((b) => /front-lit|ไฟออกหน้าหงายหลังมีบ่า/i.test(b.innerText || ""));
    if (hit) { hit.click(); return (hit.innerText || "").trim().slice(0, 120); }
    return null;
  });
  console.log("style card clicked:", clicked);
} catch (e) {
  console.log("style click err:", String(e).slice(0, 150));
}
await page.waitForTimeout(3000);

console.log("step3 clicked:", await clickStep(/customize|ปรับแต่ง/i));
await dump("step3-customize-style1");

console.log("step4 clicked:", await clickStep(/export|ส่งออก/i));
await dump("step4-export");

console.log("INV_DONE");
process.exit(0);
