import React from "react";
import ReactDOM from "react-dom/client";
import { createBrowserRouter, RouterProvider, Link } from "react-router-dom";
import App from "./App";
import Dashboard from "./pages/Dashboard";
import Records from "./pages/Records";
import RecordDetail from "./pages/RecordDetail";
import OutwardForm from "./modules/outward/OutwardForm";
import GatePassReview from "./pages/GatePassReview";
import GatePassHistory from "./pages/GatePassHistory";
import Stock from "./pages/Stock";
import Inward from "./pages/Inward";
import Notifications from "./pages/Notifications";
import Employees from "./pages/Employees";
import EmailLogs from "./pages/EmailLogs";
import Settings from "./pages/Settings";
import { ToastProvider } from "./components/ui";
import "./styles.css";
const router = createBrowserRouter([
  {
    element: <App />,
    children: [
      { path: "/", element: <Dashboard /> },
      {
        path: "/material",
        element: <Records key="material" kind="material" />,
      },
      { path: "/weft", element: <Records key="weft" kind="weft" /> },
      {
        path: "/material/new",
        element: <OutwardForm key="new-material" kind="material" />,
      },
      {
        path: "/weft/new",
        element: <OutwardForm key="new-weft" kind="weft" />,
      },
      { path: "/material/:id/edit", element: <OutwardForm kind="material" /> },
      { path: "/weft/:id/edit", element: <OutwardForm kind="weft" /> },
      { path: "/records", element: <Records key="all" /> },
      { path: "/records/:id", element: <RecordDetail /> },
      { path: "/records/:id/gate-pass", element: <GatePassReview /> },
      { path: "/gate-passes", element: <GatePassHistory /> },
      { path: "/settings", element: <Settings /> },
      { path: "/stock", element: <Stock /> },
      { path: "/weft-inward", element: <Inward key="weft" kind="weft" /> },
      { path: "/weft-inward/:id", element: <Inward kind="weft" /> },
      { path: "/inward", element: <Inward /> },
      { path: "/inward/:id", element: <Inward /> },
      { path: "/notifications", element: <Notifications /> },
      { path: "/employees", element: <Employees /> },
      { path: "/email-logs", element: <EmailLogs /> },
      {
        path: "*",
        element: (
          <div>
            <h1>Page not found</h1>
            <Link to="/">Return to dashboard</Link>
          </div>
        ),
      },
    ],
  },
]);
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ToastProvider>
      <RouterProvider router={router} />
    </ToastProvider>
  </React.StrictMode>,
);

