import { chromium } from "playwright-core";
import fs from "node:fs";

const mode = process.argv[2] || "status";
const browser = await chromium.connectOverCDP("http://localhost:9222");
const ctx = browser.contexts()[0];
let page = ctx.pages().find((p) => p.url().includes("aksorn3d"));
if (!page) {
  page = await ctx.newPage();
  await page.goto("https://aksorn3d.com/app/", { waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {});
}
await page.waitForTimeout(2500);

async function state() {
  return page.evaluate(() => {
    const txt = document.body ? document.body.innerText : "";
    return {
      url: location.href,
      title: document.title,
      logout: /log out|ออกจากระบบ/i.test(txt),
      credits: (txt.match(/\d[\d,]*\s*(credits|เครดิต)/i) || [])[0] || null,
      signin: /sign in|เข้าสู่ระบบ/i.test(txt),
      buttons: Array.from(document.querySelectorAll("button"))
        .map((b) => (b.innerText || "").trim().replace(/\s+/g, " "))
        .filter(Boolean)
        .slice(0, 50),
    };
  });
}

if (mode === "wait-login") {
  const deadline = Date.now() + 10 * 60 * 1000;
  let ok = false;
  while (Date.now() < deadline) {
    const s = await state().catch(() => null);
    if (s && (s.logout || s.credits)) { console.log("LOGIN_DETECTED", JSON.stringify(s).slice(0, 600)); ok = true; break; }
    console.log("waiting login...");
    await page.waitForTimeout(5000);
  }
  await page.screenshot({ path: "C:\\Users\\Pongo\\aksorn-cdp\\after-login.png" }).catch(() => {});
  console.log(ok ? "LOGIN_OK" : "LOGIN_TIMEOUT");
  process.exit(ok ? 0 : 2);
}

const s = await state();
console.log(JSON.stringify(s, null, 1).slice(0, 2800));
await page.screenshot({ path: "C:\\Users\\Pongo\\aksorn-cdp\\shot.png" }).catch(() => {});
console.log("CDP_OK");
process.exit(0);
