import { createApplication } from "./app/createApplication";
import { clearContainerCache } from "@rc-component/util/es/Dom/dynamicCSS";

interface MicroProps {
  container: HTMLElement | ShadowRoot;
  basePath: string;
}
const instances = new WeakMap<HTMLElement, () => void>();

export async function bootstrap(): Promise<void> {}

export async function mount({
  container,
  basePath,
}: MicroProps): Promise<void> {
  if (basePath !== "/tickets")
    throw new Error("Unsupported ticket application route base");
  const root = container.querySelector<HTMLElement>(
    "[data-device-service-root]",
  );
  if (!root || instances.has(root))
    throw new Error("Invalid ticket application container");
  root.dataset.microApplication = "tickets";
  instances.set(root, createApplication(root, basePath));
}

export async function unmount({ container }: MicroProps): Promise<void> {
  const root = container.querySelector<HTMLElement>(
    "[data-device-service-root]",
  );
  if (!root) return;
  const dispose = instances.get(root);
  if (!dispose) return;
  dispose();
  instances.delete(root);
  // qiankun mounts this UMD runtime singularly and serializes teardown. The
  // dynamic CSS map otherwise retains each old ShadowRoot after React unmount.
  // Keep this cleanup in the micro entry, outside standalone Web lifecycles.
  clearContainerCache();
  delete root.dataset.microApplication;
}
