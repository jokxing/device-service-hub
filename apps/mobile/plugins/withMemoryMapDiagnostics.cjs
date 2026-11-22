const {
  withAndroidManifest,
  withDangerousMod,
} = require("expo/config-plugins");
const fs = require("node:fs/promises");
const path = require("node:path");

const receiver = "com.deviceservicehub.diagnostics.MemoryMapReceiver";
const generatedMarker =
  "// Generated into the Android project only for the local memory-analysis APK.";

module.exports = function withMemoryMapDiagnostics(config) {
  const enabled = process.env.DSH_ANDROID_MEMORY_PROFILE === "1";
  config = withAndroidManifest(config, (mod) => {
    const application = mod.modResults.manifest.application[0];
    application.receiver = (application.receiver ?? []).filter(
      (entry) => entry.$["android:name"] !== receiver,
    );
    if (enabled)
      application.receiver.push({
        $: {
          "android:name": receiver,
          "android:exported": "true",
          "android:permission": "android.permission.DUMP",
        },
      });
    return mod;
  });
  return withDangerousMod(config, [
    "android",
    async (mod) => {
      const target = path.join(
        mod.modRequest.platformProjectRoot,
        "app/src/main/java/com/deviceservicehub/diagnostics/MemoryMapReceiver.kt",
      );
      let existing;
      try {
        existing = await fs.readFile(target, "utf8");
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
      if (existing && !existing.startsWith(generatedMarker))
        throw new Error("Refusing to replace unowned memory diagnostic source");
      if (enabled) {
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.copyFile(
          path.join(__dirname, "memory-profile/MemoryMapReceiver.kt"),
          target,
        );
      } else if (existing) await fs.unlink(target);
      return mod;
    },
  ]);
};
