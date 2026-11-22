import type { ExpoConfig } from "expo/config";
import app from "./app.json";

const config = app.expo as ExpoConfig;
export default (): ExpoConfig => {
  const memoryProfile = process.env.DSH_ANDROID_MEMORY_PROFILE === "1";
  if (
    memoryProfile &&
    (process.env.DSH_ANDROID_LOCAL_APK !== "1" ||
      process.env.DSH_ANDROID_LOOPBACK_API !== "1")
  )
    throw new Error(
      "Memory profiling requires the local Android loopback build",
    );
  return process.env.DSH_ANDROID_LOCAL_APK === "1"
    ? {
        ...config,
        name: memoryProfile ? "设备服务（内存分析）" : "设备服务（内测）",
        scheme: memoryProfile ? "deviceservicehubprofile" : config.scheme,
        extra: { ...config.extra, memoryDiagnostics: memoryProfile },
        android: {
          ...config.android,
          package: memoryProfile
            ? "com.deviceservicehub.app.profile"
            : config.android?.package,
          allowBackup: false,
        },
        plugins: [
          ...(config.plugins ?? []),
          "./plugins/withLocalAndroidTest.cjs",
        ],
      }
    : config;
};
