import { createBrowserRouter, Navigate, useLocation } from "react-router";
import { RootLayout } from "./components/RootLayout";
import { HomePage } from "./pages/HomePage";
import { DiaryPage } from "./pages/DiaryPage";
import { InterestsPage } from "./pages/InterestsPage";
import { LoginPage } from "./pages/LoginPage";
import { FitnessPage } from "./pages/FitnessPage";
import { WritePage } from "./pages/WritePage";
import { GymPage } from "./pages/GymPage";
import { GymPlanPage } from "./pages/GymPlanPage";
import { TrackPage } from "./pages/TrackPage";
import { HubPage } from "./pages/HubPage";
import { FoodApp } from "./pages/food/FoodApp";

// Old /track URLs (bookmarks, installed app) move to /app/time, keeping any query and hash.
function TrackRedirect() {
  const { search, hash } = useLocation();
  return <Navigate to={`/app/time${search}${hash}`} replace />;
}

export const router = createBrowserRouter([
  {
    path: "/",
    Component: RootLayout,
    children: [
      { index: true, Component: HomePage },
      { path: "interests", Component: InterestsPage },
      { path: "login", Component: LoginPage },
      { path: "fitness", Component: FitnessPage },
      { path: "gym", Component: GymPlanPage },
      { path: "gym/tracker", Component: GymPage },
      { path: "app", Component: HubPage },
      { path: "app/time", Component: TrackPage },
      { path: "app/organizer", Component: TrackPage },   // alias: the Organizer (was "Time")
      { path: "app/food", Component: FoodApp },
      { path: "track/*", Component: TrackRedirect },
      { path: "diary", Component: DiaryPage },
      { path: "diary/write", Component: WritePage },
      { path: "write", element: <Navigate to="/diary/write" replace /> },
      { path: "album", element: <Navigate to="/fitness" replace /> },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
]);
