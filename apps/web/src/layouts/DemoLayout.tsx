import DemoProvider from "../demo/DemoProvider";
import AppLayout from "./AppLayout";

export default function DemoLayout() {
  return (
    <DemoProvider>
      <AppLayout />
    </DemoProvider>
  );
}
