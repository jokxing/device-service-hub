import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { loadMicroApp } from "qiankun";
import type { ServiceNavigationRequest } from "@device-service-hub/contracts";

import type { MicroAppDefinition } from "./types";

interface MicroInstance {
  slot: HTMLDivElement;
  app?: ReturnType<typeof loadMicroApp>;
  onNavigate?: (message: ServiceNavigationRequest) => void;
}

// One parcel per fixed application. single-spa retains root parcels even after
// unmount, so repeated loadMicroApp calls would retain an unbounded parcel list.
// Reuse its public mount API; child roots still fully unmount on every leave.
const instances = new Map<MicroAppDefinition, MicroInstance>();

// Keep parcel-owned callbacks outside the Hook scope so cached lifecycles do not
// retain page refs or detached host elements from the first visit.
function loadInstance(instance: MicroInstance, definition: MicroAppDefinition) {
  return loadMicroApp(
    {
      name: definition.name,
      entry: definition.entry,
      container: instance.slot,
      props: {
        basePath: definition.basePath,
        onNavigate: (message: ServiceNavigationRequest) => {
          instance.onNavigate?.(message);
        },
      },
    },
    {
      sandbox: { strictStyleIsolation: true },
      singular: true,
      fetch: async (input, options) => {
        const response = await fetch(input, {
          ...options,
          signal: AbortSignal.timeout(15000),
        });
        if (!response.ok)
          throw new Error("Micro application asset unavailable");
        return response;
      },
    },
  );
}

// React effect cleanup cannot await. Serialize all mount/unmount work, including StrictMode.
let lifecycleQueue: Promise<unknown> = Promise.resolve();
function schedule(task: () => Promise<void>) {
  const result = lifecycleQueue.then(task);
  lifecycleQueue = result.catch(() => {});
  return result;
}

export function useMicroApp(
  definition: MicroAppDefinition,
  onNavigate?: (message: ServiceNavigationRequest) => void,
) {
  const container = useRef<HTMLDivElement>(null);
  const navigateRef = useRef(onNavigate);
  useLayoutEffect(() => {
    navigateRef.current = onNavigate;
  }, [onNavigate]);
  const [phase, setPhase] = useState<"loading" | "mounted" | "failed">(
    "loading",
  );
  useEffect(() => {
    const parent = container.current;
    if (!parent) return;
    let instance = instances.get(definition);
    if (!instance) {
      instance = { slot: document.createElement("div") };
      instances.set(definition, instance);
    }
    const current = instance;
    const { slot } = current;
    let disposed = false;
    setPhase("loading");
    void schedule(async () => {
      if (disposed) return;
      parent.appendChild(slot);
      current.onNavigate = (message) => {
        if (!disposed) navigateRef.current?.(message);
      };
      if (current.app) {
        if (current.app.getStatus() !== "NOT_MOUNTED")
          throw new Error("Micro application is not ready to remount");
        await current.app.mount();
      } else {
        current.app = loadInstance(current, definition);
        await current.app.mountPromise;
      }
      if (!disposed) setPhase("mounted");
    }).catch(() => {
      if (!disposed) setPhase("failed");
    });
    return () => {
      disposed = true;
      void schedule(async () => {
        try {
          if (current.app?.getStatus() === "MOUNTED")
            await current.app.unmount();
        } finally {
          current.onNavigate = undefined;
          slot.remove();
        }
      }).catch(() => console.error("子应用卸载失败：" + definition.name));
    };
  }, [definition]);
  // qiankun 2 caches failed HTML/lifecycle promises; reload also clears that cache.
  return { container, phase, retry: () => window.location.reload() };
}
