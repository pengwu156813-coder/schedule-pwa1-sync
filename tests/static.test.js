const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.webmanifest"), "utf8"));
const serviceWorker = fs.readFileSync(path.join(root, "sw.js"), "utf8");

test("loads core and app scripts in order", () => {
  const coreIndex = html.indexOf('src="./core.js"');
  const appIndex = html.indexOf('src="./app.js"');

  assert.ok(coreIndex > -1, "core.js script is included");
  assert.ok(appIndex > -1, "app.js script is included");
  assert.ok(coreIndex < appIndex, "core.js loads before app.js");
});

test("all queried UI ids exist in the HTML", () => {
  const match = app.match(/function queryElements\(\) \{\s*\[\s*([\s\S]*?)\s*\]\.forEach\(\(id\)/);
  assert.ok(match, "queryElements id list is readable");

  const ids = Array.from(match[1].matchAll(/"([^"]+)"/g), (item) => item[1]);
  const missing = ids.filter((id) => !html.includes(`id="${id}"`));

  assert.deepEqual(missing, []);
});

test("statistics modes cover day, week, and month", () => {
  const modes = Array.from(html.matchAll(/data-mode="([^"]+)"/g), (item) => item[1]).sort();

  assert.deepEqual(modes, ["day", "month", "week"]);
});

test("calendar and analytics landmarks are present", () => {
  assert.match(html, /aria-label="日程工作区"/);
  assert.match(html, /aria-label="日历"/);
  assert.match(html, /aria-label="日程编辑"/);
  assert.match(html, /aria-label="统计分析"/);
});

test("PWA assets are wired into the page", () => {
  assert.match(html, /rel="manifest" href="\.\/manifest\.webmanifest"/);
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.theme_color, "#7c3aed");
  assert.match(serviceWorker, /CACHE_NAME/);
  assert.match(serviceWorker, /\.\/index\.html/);
});

test("cloud sync controls and Supabase table are wired", () => {
  assert.match(html, /aria-label="云端同步"/);
  assert.match(app, /const SYNC_TABLE = "schedule_profiles"/);
  assert.match(app, /async function syncCloud/);
  assert.match(app, /navigator\.serviceWorker\.register/);
});
