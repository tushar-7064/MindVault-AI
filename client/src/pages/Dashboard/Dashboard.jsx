import { Link } from "react-router-dom";
import "./Dashboard.css";
import { useAuth } from "../context/AuthContext";

const Dashboard = () => {
  const { user } = useAuth();

  const userName =
    user?.displayName ||
    user?.name ||
    user?.email?.split("@")[0] ||
    "User";

  // Replace these static values with API data when available.
  const stats = [
    {
      id: 1,
      icon: "📁",
      value: "3",
      label: "Total Documents",
    },
    {
      id: 2,
      icon: "💬",
      value: "73",
      label: "Total Questions",
    },
    {
      id: 3,
      icon: "☁️",
      value: "0.2 MB",
      label: "Storage Used",
    },
    {
      id: 4,
      icon: "🗂️",
      value: "65",
      label: "Conversations",
    },
  ];

  return (
    <div className="dashboard-container">
      <main className="dashboard-main">
        {/* Welcome Section */}
        <section className="welcome-section">
          <h1>Welcome back, {userName} 👋</h1>
          <p>
            Your personal AI workspace. Upload documents and
            get answers with MindVault AI.
          </p>

          <div className="dashboard-quick-actions">
            <Link to="/documents" className="quick-action-btn">
              + Upload Document
            </Link>

            <Link to="/chat" className="quick-action-btn secondary">
              💬 Ask AI
            </Link>
          </div>
        </section>

        {/* Statistics Section */}
        <section className="stats-grid">
          {stats.map((stat) => (
            <div className="stat-card" key={stat.id}>
              <div className="stat-icon">{stat.icon}</div>

              <div className="stat-info">
                <h3>{stat.value}</h3>
                <p>{stat.label}</p>
              </div>
            </div>
          ))}
        </section>

        {/* Recent Documents Section */}
        <section className="recent-documents">
          <div className="section-header">
            <h2>Recent Documents</h2>

            <Link to="/documents" className="view-all-link">
              View all →
            </Link>
          </div>

          {/* Keep your existing dynamic document list here. */}
          <div className="empty-documents">
            <div className="empty-documents-icon">📂</div>
            <h3>Your documents will appear here</h3>
            <p>
              Upload a document to organize your files and ask
              MindVault AI questions about their content.
            </p>

            <Link to="/documents" className="quick-action-btn">
              Upload Your First Document
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
};

export default Dashboard;