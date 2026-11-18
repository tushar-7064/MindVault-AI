import { NavLink, useNavigate, useLocation } from "react-router-dom";
import SmartAiLogo from "./SmartAiLogo";

import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { getAccount } from "../services/featureService";
import { getActiveChatId, clearActiveChatId } from "../utils/chatSession";

const menuItems = [
  {
    section: "MAIN",
    items: [
      {
        path: "/dashboard",
        icon: "⌂",
        label: "Dashboard",
      },
      {
        path: "/documents",
        icon: "▣",
        label: "My Documents",
      },
      {
        path: "/chat",
        icon: "✦",
        label: "AI Assistant",
      },
      {
        path: "/search",
        icon: "⌕",
        label: "Search",
      },
      {
        path: "/compare",
        icon: "⇄",
        label: "Compare Documents",
      },
      // {
      //   path: "/study",
      //   icon: "✎",
      //   label: "Quizzes & Flashcards",
      // },
      // {
      //   path: "/shared",
      //   icon: "⇆",
      //   label: "Shared with me",
      // },
    ],
  },

  {
    section: "ACTIVITY",
    items: [
      {
        path: "/chat-history",
        icon: "◷",
        label: "Chat History",
      },
      {
        path: "/usage",
        icon: "◫",
        label: "Usage",
      },
    ],
  },

  {
    section: "ACCOUNT",
    items: [
      {
        path: "/profile",
        icon: "◯",
        label: "Profile",
      },
      {
        path: "/settings",
        icon: "⚙",
        label: "Settings",
      },
    ],
  },
];

export default function Sidebar() {
  const navigate = useNavigate();
  const location = useLocation();

  const { currentUser, logout } = useAuth();

  // Role + real storage usage from the server
  const [account, setAccount] = useState(null);

  useEffect(() => {
    getAccount().then(setAccount).catch(() => { });
  }, []);

  const usedBytes = account?.usage?.storage_bytes ?? 0;
  const maxBytes = account?.limits?.max_storage_bytes ?? 0;
  const percent = maxBytes ? Math.min(100, Math.round((usedBytes / maxBytes) * 100)) : 0;
  const fmtSize = (b) =>
    b >= 1073741824 ? `${(b / 1073741824).toFixed(1)} GB` : `${Math.round(b / 1048576)} MB`;

  const sections =
    account?.user?.role === "admin"
      ? [
        ...menuItems,
        { section: "ADMIN", items: [{ path: "/admin", icon: "⛨", label: "Admin Dashboard" }] },
      ]
      : menuItems;

  const handleLogout = async () => {
    clearActiveChatId();
    const result = await logout();

    if (result.success) {
      navigate("/login");
    }
  };

  const displayName =
    currentUser?.displayName ||
    currentUser?.email?.split("@")[0] ||
    "User";

  const email = currentUser?.email || "";

  return (
    <aside className="sidebar">
      {/* =========================================
          LOGO
      ========================================= */}

      <div className="sidebar-logo">
        <SmartAiLogo size={36} />

        <div className="sidebar-logo-text">
          <span className="sidebar-logo-name">
            MindVault
          </span>

          <span className="sidebar-logo-ai">
            AI
          </span>
        </div>
      </div>

      {/* =========================================
          NEW AI CHAT
      ========================================= */}

      <button
        type="button"
        className="sidebar-new-chat"
        onClick={() => {
          clearActiveChatId();
          navigate("/chat?new=true");
        }}
      >
        <span className="new-chat-icon">
          ＋
        </span>

        <span>New AI Chat</span>
      </button>

      {/* =========================================
          NAVIGATION
      ========================================= */}

      <nav className="sidebar-navigation">
        {sections.map((section) => (
          <div
            className="sidebar-section"
            key={section.section}
          >
            <div className="sidebar-section-title">
              {section.section}
            </div>

            {section.items.map((item) => {
              const isMatch =
                (item.path === "/chat" && location.pathname.startsWith("/chat")) ||
                (item.path === "/documents" && location.pathname.startsWith("/documents"));

              const activeChatId = getActiveChatId();

              const targetPath =
                item.path === "/chat" && activeChatId
                  ? `/chat/${activeChatId}`
                  : item.path;

              return (
                <NavLink
                  key={item.path}
                  to={targetPath}
                  className={({ isActive }) =>
                    `sidebar-link ${isActive || isMatch ? "active" : ""}`
                  }
                >
                  <span className="sidebar-link-icon">
                    {item.icon}
                  </span>

                  <span className="sidebar-link-label">
                    {item.label}
                  </span>
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      {/* =========================================
          STORAGE
      ========================================= */}

      <div className="sidebar-storage">
        <div className="storage-header">
          <span>Storage</span>
          <span>{percent}%</span>
        </div>

        <div className="storage-bar">
          <div className="storage-progress" style={{ width: `${percent}%` }}></div>
        </div>

        <div className="storage-info">
          <span>{fmtSize(usedBytes)}</span>
          <span>{maxBytes ? fmtSize(maxBytes) : "—"}</span>
        </div>
      </div>

      {/* =========================================
          USER
      ========================================= */}

      <div className="sidebar-user">
        <div className="sidebar-avatar">
          {displayName
            .charAt(0)
            .toUpperCase()}
        </div>

        <div className="sidebar-user-info">
          <strong>{displayName}</strong>

          <span>{email}</span>
        </div>

        <button
          type="button"
          className="sidebar-logout"
          onClick={handleLogout}
          title="Logout"
          aria-label="Logout"
        >
          ↪
        </button>
      </div>
    </aside>
  );
}
