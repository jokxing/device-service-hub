import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const { getConfig } = require("@expo/config");

test("Memory profile config is opt-in and isolated from normal Android builds", () => {
  const keys = [
    "DSH_ANDROID_LOCAL_APK",
    "DSH_ANDROID_MEMORY_PROFILE",
    "DSH_ANDROID_LOOPBACK_API",
  ];
  const previous = keys.map((key) => process.env[key]);
  const config = () =>
    getConfig("apps/mobile", { skipSDKVersionRequirement: true }).exp;
  try {
    for (const key of keys) delete process.env[key];
    assert.equal(config().android.package, "com.deviceservicehub.app");
    assert.equal(config().scheme, "deviceservicehub");
    assert.notEqual(config().extra?.memoryDiagnostics, true);
    process.env.DSH_ANDROID_MEMORY_PROFILE = "1";
    assert.throws(
      config,
      /Memory profiling requires the local Android loopback build/,
    );
    process.env.DSH_ANDROID_LOCAL_APK = "1";
    assert.throws(
      config,
      /Memory profiling requires the local Android loopback build/,
    );
    process.env.DSH_ANDROID_LOOPBACK_API = "1";
    assert.equal(config().android.package, "com.deviceservicehub.app.profile");
    assert.equal(config().scheme, "deviceservicehubprofile");
    assert.equal(config().extra.memoryDiagnostics, true);
    delete process.env.DSH_ANDROID_MEMORY_PROFILE;
    assert.equal(config().android.package, "com.deviceservicehub.app");
    assert.equal(config().scheme, "deviceservicehub");
    assert.equal(config().android.allowBackup, false);
    assert.equal(config().extra.memoryDiagnostics, false);
  } finally {
    keys.forEach((key, index) => {
      if (previous[index] === undefined) delete process.env[key];
      else process.env[key] = previous[index];
    });
  }
});
