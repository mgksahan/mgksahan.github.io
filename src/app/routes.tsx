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
import { PeoplePage } from "./pages/PeoplePage";
import { FriendsPage } from "./pages/FriendsPage";
import { ThemePage } from "./pages/ThemePage";
import { ActivityPage } from "./pages/ActivityPage";
import { ShoppingPage } from "./pages/ShoppingPage";
import { Gate } from "./components/Gate";
import { SECTIONS } from "./context/AuthContext";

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
      { path: "fitness", element: <Gate anyOf={["food", "gym"]}><FitnessPage /></Gate> },
      { path: "gym", element: <Gate anyOf={["gym"]}><GymPlanPage /></Gate> },
      { path: "gym/tracker", element: <Gate anyOf={["gym"]}><GymPage /></Gate> },
      { path: "app", element: <Gate anyOf={SECTIONS}><HubPage /></Gate> },
      { path: "app/time", element: <Gate anyOf={["organizer"]}><TrackPage /></Gate> },
      { path: "app/organizer", element: <Gate anyOf={["organizer"]}><TrackPage /></Gate> },   // alias: the Organizer (was "Time")
      { path: "app/food", element: <Gate anyOf={["food"]}><FoodApp /></Gate> },
      { path: "app/shopping", element: <Gate anyOf={["shopping"]}><ShoppingPage /></Gate> },
      { path: "app/friends", element: <Gate anyOf={SECTIONS}><FriendsPage /></Gate> },
      { path: "app/theme", element: <Gate anyOf={SECTIONS}><ThemePage /></Gate> },
      { path: "app/activity", element: <Gate anyOf={["food"]}><ActivityPage /></Gate> },
      { path: "app/people", element: <Gate ownerOnly><PeoplePage /></Gate> },
      { path: "track/*", Component: TrackRedirect },
      { path: "diary", Component: DiaryPage },
      { path: "diary/write", Component: WritePage },
      { path: "write", element: <Navigate to="/diary/write" replace /> },
      { path: "album", element: <Navigate to="/fitness" replace /> },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
]);
