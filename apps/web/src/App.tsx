import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ROUTES } from "./app/routes";
import { lazy } from "react";
import RouteBoundary from "./shared/components/RouteBoundary";
const DemoLayout = lazy(() =>
  import("./app/demoRoutes").then((routes) => ({ default: routes.DemoLayout })),
);
const TicketsPage = lazy(() =>
  import("./app/demoRoutes").then((routes) => ({
    default: routes.TicketsPage,
  })),
);
const DevicesPage = lazy(() =>
  import("./app/demoRoutes").then((routes) => ({
    default: routes.DevicesPage,
  })),
);
const RepairRecordsPage = lazy(() =>
  import("./app/demoRoutes").then((routes) => ({
    default: routes.RepairRecordsPage,
  })),
);
const SessionBoundary = lazy(() => import("./features/auth/SessionBoundary"));
const LoginPage = lazy(() => import("./pages/LoginPage"));
const ConnectedDevicesPage = lazy(() => import("./pages/ConnectedDevicesPage"));
const ServiceLayout = lazy(() => import("./layouts/ServiceLayout"));
const MyTicketsPage = lazy(() => import("./pages/MyTicketsPage"));
const MyTicketDetailPage = lazy(() => import("./pages/MyTicketDetailPage"));
const AdminTicketsPage = lazy(() => import("./pages/AdminTicketsPage"));
const MyTasksPage = lazy(() => import("./pages/MyTasksPage"));
const MyTaskDetailPage = lazy(() => import("./pages/MyTaskDetailPage"));
const ServiceOrdersPage = lazy(() => import("./pages/ServiceOrdersPage"));
const ServiceOrderDetailPage = lazy(
  () => import("./pages/ServiceOrderDetailPage"),
);

export default function App({ basename }: { basename?: string }) {
  return (
    <BrowserRouter basename={basename}>
      <RouteBoundary>
        <Routes>
          <Route element={<SessionBoundary />}>
            <Route path={ROUTES.login} element={<LoginPage />} />
            <Route element={<ServiceLayout />}>
              <Route
                path={ROUTES.serviceOrders}
                element={<ServiceOrdersPage />}
              />
              <Route
                path={ROUTES.serviceOrders + "/:id"}
                element={<ServiceOrderDetailPage />}
              />
              <Route path={ROUTES.serviceTasks} element={<MyTasksPage />} />
              <Route
                path={ROUTES.serviceTasks + "/:id"}
                element={<MyTaskDetailPage />}
              />
              <Route
                path={ROUTES.serviceAdminTickets}
                element={<AdminTicketsPage />}
              />
              <Route
                path={ROUTES.serviceDevices}
                element={<ConnectedDevicesPage />}
              />
              <Route path={ROUTES.serviceTickets} element={<MyTicketsPage />} />
              <Route
                path={ROUTES.serviceTickets + "/:id"}
                element={<MyTicketDetailPage />}
              />
            </Route>
          </Route>
          <Route element={<DemoLayout />}>
            <Route index element={<Navigate to={ROUTES.tickets} replace />} />
            <Route path={ROUTES.tickets} element={<TicketsPage />} />
            <Route path={ROUTES.devices} element={<DevicesPage />} />
            <Route path={ROUTES.records} element={<RepairRecordsPage />} />
            <Route
              path="*"
              element={<Navigate to={ROUTES.tickets} replace />}
            />
          </Route>
        </Routes>
      </RouteBoundary>
    </BrowserRouter>
  );
}
