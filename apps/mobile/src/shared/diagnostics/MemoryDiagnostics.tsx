import Constants from "expo-constants";
import { useEffect, useState } from "react";
import { AppState, Platform, StyleSheet, Text, View } from "react-native";

type HeapMemory = { totalJSHeapSize?: number; usedJSHeapSize?: number };

// Numeric counters only, for the isolated local analysis package. The allocated
// byte count is not a post-GC live-object count or a retaining-path analysis.
function readHeap(): string {
  const memory = (performance as Performance & { memory?: HeapMemory }).memory;
  const total = memory?.totalJSHeapSize;
  const used = memory?.usedJSHeapSize;
  return Number.isSafeInteger(total) && Number.isSafeInteger(used)
    ? `JSHEAP total=${total} used=${used}`
    : "JSHEAP unavailable";
}

function HeapCounter() {
  const [counter, setCounter] = useState(readHeap);
  useEffect(() => {
    const interval = setInterval(() => {
      if (AppState.currentState === "active") setCounter(readHeap());
    }, 5000);
    return () => clearInterval(interval);
  }, []);
  return (
    <View pointerEvents="none" style={styles.panel}>
      <Text testID="memory-heap-counter" style={styles.text}>
        {counter}
      </Text>
    </View>
  );
}

export default function MemoryDiagnostics() {
  return Platform.OS === "android" &&
    Constants.expoConfig?.android?.package ===
      "com.deviceservicehub.app.profile" &&
    Constants.expoConfig?.extra?.memoryDiagnostics === true ? (
    <HeapCounter />
  ) : null;
}

const styles = StyleSheet.create({
  panel: {
    position: "absolute",
    bottom: 32,
    alignSelf: "center",
    backgroundColor: "#ffffff",
  },
  text: { fontSize: 13, color: "#263248" },
});
