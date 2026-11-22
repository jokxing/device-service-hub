import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { openLocalAndroid } from "./android-local.mjs";
import { openAndroidUi } from "./android-ui.mjs";
import { openLocalApi } from "./local-api.mjs";

export async function openMobileProfile({
  requireMaps = false,
  install = true,
} = {}) {
  const local = openLocalApi();
  const android = openLocalAndroid();
  const ui = openAndroidUi(android);
  const pkg = "com.deviceservicehub.app.profile";
  const build = JSON.parse(
    await fs.readFile(
      ".local/artifacts/android/build-info-profile.json",
      "utf8",
    ),
  );
  assert.equal(build.package, pkg);
  assert.equal(build.profileable, true);
  assert.equal(build.metroRequired, false);
  assert.equal(build.apiUrl, "http://127.0.0.1:3001/api");
  assert.equal(
    createHash("sha256")
      .update(await fs.readFile(build.apk))
      .digest("hex"),
    build.sha256,
  );
  await local.waitForApi();
  android.connect();
  const manifest = execFileSync(
    path.resolve(".local/android-build/sdk/build-tools/36.0.0/aapt2.exe"),
    ["dump", "xmltree", "--file", "AndroidManifest.xml", build.apk],
    { encoding: "utf8", windowsHide: true },
  );
  assert.ok(
    /E: profileable[\s\S]{0,250}android:shell[^\r\n]*=true/.test(manifest),
  );
  if (requireMaps) {
    const receiver = manifest.match(
      /E: receiver[^\n]*\n(?:(?!\s*E:)[\s\S])*?MemoryMapReceiver(?:(?!\s*E:)[\s\S])*/,
    )?.[0];
    assert.ok(
      receiver?.includes("android.permission.DUMP"),
      "The map receiver must require DUMP permission",
    );
  }
  if (install) console.log(android.run(["install", "-r", build.apk]).trim());
  const installed = (name) =>
    android
      .run(["shell", "pm", "path", name])
      .trim()
      .split(/\r?\n/)[0]
      .replace(/^package:/, "");
  const installedHash = (name) =>
    android.run(["shell", "sha256sum", installed(name)]).split(/\s/)[0];
  assert.equal(installedHash(pkg), build.sha256);
  const baselineHash = installedHash("com.deviceservicehub.app");
  assert.equal(
    /DEBUGGABLE/.test(android.run(["shell", "dumpsys", "package", pkg])),
    false,
  );
  android.run(["reverse", "tcp:3001", "tcp:3001"]);
  async function launchDevices() {
    android.run(["shell", "am", "force-stop", pkg]);
    android.run([
      "shell",
      "am",
      "start",
      "-W",
      "-a",
      "android.intent.action.VIEW",
      "-d",
      "deviceservicehubprofile:///devices",
      "-p",
      pkg,
    ]);
    await new Promise((resolve) => setTimeout(resolve, 1000));
    if (android.hierarchy().includes("登录设备服务")) {
      try {
        await ui.login(
          "reporter.a",
          process.env.SEED_ACCOUNT_PASSWORD,
          "AC-001",
        );
      } catch {
        throw new Error(
          "Profile APK login did not complete; inspect the local emulator",
        );
      }
    }
    const screen = await ui.waitFor("查看设备详情");
    assert.ok(screen.includes("张明") && screen.includes("AC-001"));
  }
  return {
    android,
    ui,
    pkg,
    build,
    baselineHash,
    installedHash,
    launchDevices,
  };
}
