/**
 * Gate `determinism`: renders every route of every scenario twice, each time
 * in a fresh browser context (so a fresh world), at the configured viewport,
 * and compares a hash of the visible DOM and a perceptual hash (dHash) of a
 * screenshot. Any difference fails with the route and the first differing
 * text. The first render's screenshots go to report/screenshots/ for the PR
 * grid. Writes report/determinism.json.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  REPORT,
  crawlTargets,
  domHash,
  fail,
  launch,
  openScenario,
  perceptualHash,
  sha,
  signOut,
  sim,
  startServer,
  writeReport,
  type Shot,
} from "./lib";

const server = await startServer();
const base = server.url;
const browsing = await launch(base);
const results: { scenario: string; route: string; slug: string; dom: string[]; phash: string[]; pixels: string[]; ok: boolean }[] = [];
const problems: string[] = [];

async function render(shot: Shot) {
  const ctx = await browsing.newContext();
  const page = await openScenario(ctx, base, shot.scenario, shot.slug === "sign-in" ? "/invoices" : shot.route);
  if (shot.slug === "sign-in") {
    await signOut(page);
    await page.goto(`${base}/sign-in`);
    await page.waitForFunction(() => Boolean(window.__dittoSim));
    await page.evaluate(() => window.__dittoSim!.ready());
  }
  await page.addStyleTag({ content: "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}" });
  await page.evaluate(() => window.__dittoSim!.ready());
  const { hash, html } = await domHash(page);
  const png = await page.screenshot({ type: "png" });
  const phash = await perceptualHash(page, png);
  await ctx.close();
  return { hash, html, png, phash };
}

function firstDiff(a: string, b: string): string {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return `…${a.slice(Math.max(0, i - 60), i + 60)}… vs …${b.slice(Math.max(0, i - 60), i + 60)}…`;
}

try {
  for (const scenario of sim.scenarios) {
    const ctx = await browsing.newContext();
    const shots = await crawlTargets(ctx, base, scenario);
    await ctx.close();
    for (const shot of shots) {
      const a = await render(shot);
      const b = await render(shot);
      const ok = a.hash === b.hash && a.phash === b.phash;
      if (!ok) {
        problems.push(
          `${scenario} ${shot.route}: ${a.hash !== b.hash ? `DOM differs (${firstDiff(a.html, b.html)})` : ""}${a.phash !== b.phash ? ` screenshot dHash ${a.phash} vs ${b.phash}` : ""}`,
        );
      }
      const dir = path.join(REPORT, "screenshots", scenario);
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(dir, `${shot.slug}.png`), a.png);
      results.push({ scenario, route: shot.route, slug: shot.slug, dom: [a.hash, b.hash], phash: [a.phash, b.phash], pixels: [sha(a.png), sha(b.png)], ok });
      console.log(`  ${ok ? "✓" : "✗"} ${scenario} ${shot.slug}  dom ${a.hash}  dHash ${a.phash}${sha(a.png) === sha(b.png) ? "  pixels identical" : ""}`);
    }
  }
} finally {
  await browsing.close();
  server.stop();
}

writeReport("determinism.json", { viewport: sim.viewport, clock: sim.determinism.clock, seed: sim.determinism.seed, routes: results });
if (problems.length) fail(`determinism: ${problems.length} route(s) differ between two renders\n  ${problems.join("\n  ")}`);
const identical = results.filter((r) => r.pixels[0] === r.pixels[1]).length;
console.log(`✓ determinism: ${results.length} routes × 2 renders, identical DOM and dHash (${identical}/${results.length} pixel-identical)`);
