// Keep the demo layout and its small route set in one loading group so a cold
// navigation does not discover the page only after the layout has rendered.
export { default as DemoLayout } from "../layouts/DemoLayout";
export { default as TicketsPage } from "../pages/TicketsPage";
export { default as DevicesPage } from "../pages/DevicesPage";
export { default as RepairRecordsPage } from "../pages/RepairRecordsPage";
