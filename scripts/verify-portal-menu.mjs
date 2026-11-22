import assert from "node:assert/strict";
import { openLocalApi } from "./lib/local-api.mjs";
import { openLocalBrowser } from "./lib/browser.mjs";

const local = openLocalApi();
await local.waitForApi();
const { context, page, errors } = await openLocalBrowser("portal-menu-profile");
const origin = "http://127.0.0.1:3000";
const chunkPattern = "**/_next/static/chunks/*.js";
let signedIn = false;
let release = () => {};
try {
  await context.clearCookies();
  const response = await context.request.post(origin + "/api/auth/login", {
    headers: { Origin: origin },
    data: {
      username: "reporter.a",
      password: process.env.SEED_ACCOUNT_PASSWORD,
    },
  });
  assert.equal(response.status(), 200);
  signedIn = true;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin + "/devices", { waitUntil: "networkidle" });
  const menuButton = page.getByRole("button", {
    name: "打开门户导航",
    exact: true,
  });
  const drawerNav = page.locator('.ant-drawer-body nav[aria-label="门户导航"]');
  let delayedRequests = 0;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await page.route(chunkPattern, async (route) => {
    delayedRequests++;
    await gate;
    await route.continue();
  });
  await menuButton.click();
  await page.getByRole("status").filter({ hasText: "正在加载导航" }).waitFor();
  await page.screenshot({ path: ".local/performance/portal-menu-loading.png" });
  await page.getByRole("button", { name: "取消", exact: true }).click();
  assert.equal(await menuButton.getAttribute("aria-expanded"), "false");
  release();
  await page.waitForLoadState("networkidle");
  assert.ok(
    delayedRequests > 0,
    "Drawer must request a deferred script after initial load",
  );
  await drawerNav.waitFor({ state: "hidden" });
  await page.unroute(chunkPattern);
  await menuButton.click();
  await drawerNav.getByRole("link", { name: "我的报修", exact: true }).click();
  await page.getByRole("heading", { name: "我的报修", exact: true }).waitFor();
  await drawerNav.waitFor({ state: "hidden" });
  assert.deepEqual(errors, []);

  // New document resets lazy-module state; fail only scripts requested on open.
  await page.goto(origin + "/devices", { waitUntil: "networkidle" });
  await page.route(chunkPattern, (route) => route.abort());
  await menuButton.click();
  const failure = page.getByRole("alert").filter({ hasText: "导航加载失败" });
  await failure.waitFor();
  await page.getByRole("heading", { name: "我的设备", exact: true }).waitFor();
  await page.screenshot({ path: ".local/performance/portal-menu-failure.png" });
  await failure.getByRole("button", { name: "关闭提示" }).click();
  await failure.waitFor({ state: "hidden" });
  await menuButton.click();
  await failure.waitFor();
  await page.unroute(chunkPattern);
  await failure.getByRole("button", { name: "重新加载页面" }).click();
  await page.getByRole("heading", { name: "我的设备", exact: true }).waitFor();
  // Errors caused by the intentional failed script are scoped to that document.
  errors.length = 0;
  await menuButton.click();
  await drawerNav
    .getByRole("link", { name: "我的设备", exact: true })
    .waitFor();
  await page.screenshot({
    path: ".local/performance/portal-menu-recovered.png",
  });
  await page.keyboard.press("Escape");
  await drawerNav.waitFor({ state: "hidden" });
  assert.equal(
    await menuButton.evaluate((button) => button === document.activeElement),
    true,
    "Closing the drawer must restore focus to its trigger",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Passed: deferred request, loading cancellation without reopen, navigation close, isolated asset failure, reload recovery, Escape/focus and 390px menu.",
  );
} finally {
  release();
  try {
    if (signedIn) {
      const response = await context.request.post(origin + "/api/auth/logout", {
        headers: { Origin: origin },
      });
      assert.equal(response.status(), 204);
    }
  } finally {
    await context.clearCookies();
    await context.close();
  }
}
