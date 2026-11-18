import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import NotificationBell from "./NotificationBell";
import { useTheme } from "../hooks/useTheme";

const pageTitles = {
  "/dashboard": {
    title: "Dashboard",
    subtitle: "Your knowledge at a glance",
  },
  "/documents": {
    title: "My Documents",
    subtitle: "Manage your personal knowledge base",
  },
  "/documents/upload": {
    title: "Upload Document",
    subtitle: "Add new knowledge to your vault",
  },
  "/chat": {
    title: "AI Assistant",
    subtitle: "Ask questions about your knowledge",
  },
  "/chat-history": {
    title: "Chat History",
    subtitle: "Continue your previous conversations",
  },
  "/search": {
    title: "Search",
    subtitle: "Find anything in your knowledge vault",
  },
  "/profile": {
    title: "Profile",
    subtitle: "Manage your personal information",
  },
  "/settings": {
    title: "Settings",
    subtitle: "Customize your MindVault experience",
  },
  "/usage": {
    title: "Usage",
    subtitle: "Track your knowledge vault usage",
  },
  "/compare": {
    title: "Compare Documents",
    subtitle: "See what changed between two documents",
  },
  "/study": {
    title: "Quizzes & Flashcards",
    subtitle: "Learn from your documents",
  },
  "/shared": {
    title: "Shared with me",
    subtitle: "Documents others shared with you",
  },
  "/admin": {
    title: "Admin Dashboard",
    subtitle: "System and user overview",
  },
};

export default function Topbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const currentPage = pageTitles[location.pathname] || {
    title: "MindVault AI",
    subtitle: "Your personal AI knowledge vault",
  };

  const displayName =
    currentUser?.displayName ||
    currentUser?.email?.split("@")[0] ||
    "User";

  const avatarLetter = displayName.charAt(0).toUpperCase();

  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="topbar-page-info">
          <h1>{currentPage.title}</h1>
          <p>{currentPage.subtitle}</p>
        </div>
      </div>

      <div className="topbar-right">
        {/* Search */}
        <button
          className="topbar-icon-button"
          onClick={() => navigate("/search")}
          title="Search"
        >
          ⌕
        </button>

        {/* Theme */}
        <button
          className="topbar-icon-button"
          onClick={toggleTheme}
          title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          aria-label="Toggle theme"
        >
          {theme === "dark" ? "☀" : "☾"}
        </button>

        {/* Notifications */}
        <NotificationBell />

        <div className="topbar-divider"></div>

        {/* User */}
        <button
          className="topbar-user"
          onClick={() => navigate("/profile")}
        >
          <div className="topbar-avatar">{avatarLetter}</div>

          <div className="topbar-user-info">
            <strong>{displayName}</strong>
            <span>Personal Account</span>
          </div>

          <span className="topbar-user-arrow">⌄</span>
        </button>
      </div>
    </header>
  );
}