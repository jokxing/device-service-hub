import assert from "node:assert/strict";
import { openLocalBrowser } from "./lib/browser.mjs";
const { context, page } = await openLocalBrowser("web-route-loading-profile");
const origin = "http://127.0.0.1:4193";
const scripts = [];
page.on("request", (r) => {
  if (r.resourceType() === "script") scripts.push(new URL(r.url()).pathname);
});
try {
  await page.route("**/assets/LoginPage-*.js", (r) => r.abort());
  await page.goto(origin + "/login");
  await page.getByRole("alert").filter({ hasText: "页面加载失败" }).waitFor();
  await page.screenshot({ path: ".local/web-route-load-failure.png" });
  await page.unroute("**/assets/LoginPage-*.js");
  await page.getByRole("button", { name: "重新加载页面" }).click();
  await page
    .getByRole("heading", { name: "登录设备服务", exact: true })
    .waitFor();
  assert.ok(
    !scripts.some((p) =>
      /\/(demoRoutes|DemoLayout|AdminTicketsPage|MyTaskDetailPage|ServiceOrderDetailPage)-/.test(
        p,
      ),
    ),
    "Login must not download unrelated route chunks",
  );
  scripts.length = 0;
  await page.goto(origin + "/tickets");
  await page.getByRole("heading", { name: /工单工作台/ }).waitFor();
  assert.ok(
    scripts.some((p) => /\/demoRoutes-/.test(p)),
    "Demo route group loads on demand",
  );
  assert.ok(
    !scripts.some((p) => /\/(TicketsPage|DemoLayout)-/.test(p)),
    "Demo layout and page must not form separate route requests",
  );
  await page.screenshot({ path: ".local/web-demo-loading-group.png" });
  console.log(
    "Production route chunk failure is recoverable by reload; login avoids unrelated demo/admin/task/order chunks.",
  );
} finally {
  await context.close();
}
