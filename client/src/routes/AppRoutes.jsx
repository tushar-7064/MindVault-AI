import { Routes, Route } from "react-router-dom";

// Protected Route
import ProtectedRoute from "../components/ProtectedRoute";

// Layout
import DashboardLayout from "../layouts/DashboardLayout";

// Public Pages
import Landing from "../pages/Landing";
import Login from "../pages/Login";
import Register from "../pages/Register";
import ForgotPassword from "../pages/ForgotPassword";

// Protected Pages
import Dashboard from "../pages/Dashboard";
import MyDocuments from "../pages/MyDocuments";
import UploadDocument from "../pages/UploadDocument";
import DocumentDetails from "../pages/DocumentDetails";
import AiChat from "../pages/AiChat";
import Search from "../pages/Search";
import ChatHistory from "../pages/ChatHistory";
import Profile from "../pages/Profile";
import Settings from "../pages/Settings";
import Usage from "../pages/Usage";
import CompareDocuments from "../pages/CompareDocuments";
import Study from "../pages/Study";
import { SharedList, SharedViewer } from "../pages/SharedDocuments";
import Admin from "../pages/Admin";

// 404
import NotFound from "../pages/NotFound";

const AppRoutes = () => {
  return (
    <Routes>

      {/* =========================================
          PUBLIC ROUTES
      ========================================= */}

      <Route path="/" element={<Landing />} />

      <Route
        path="/login"
        element={<Login />}
      />

      <Route
        path="/register"
        element={<Register />}
      />

      <Route
        path="/forgot-password"
        element={<ForgotPassword />}
      />


      {/* =========================================
          PROTECTED ROUTES
      ========================================= */}

      <Route
        element={
          <ProtectedRoute>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >

        {/* Dashboard */}
        <Route
          path="/dashboard"
          element={<Dashboard />}
        />


        {/* Documents */}
        <Route
          path="/documents"
          element={<MyDocuments />}
        />

        <Route
          path="/documents/upload"
          element={<UploadDocument />}
        />

        {/* Document Details */}
        <Route
          path="/documents/:id"
          element={<DocumentDetails />}
        />


        {/* AI Chat */}
        <Route
          path="/chat"
          element={<AiChat />}
        />

        <Route
          path="/chat/:conversationId"
          element={<AiChat />}
        />


        {/* Chat History */}
        <Route
          path="/chat-history"
          element={<ChatHistory />}
        />


        {/* Search */}
        <Route
          path="/search"
          element={<Search />}
        />


        {/* Profile */}
        <Route
          path="/profile"
          element={<Profile />}
        />


        {/* Settings */}
        <Route
          path="/settings"
          element={<Settings />}
        />


        {/* Usage */}
        <Route
          path="/usage"
          element={<Usage />}
        />

        {/* Compare Documents */}
        <Route
          path="/compare"
          element={<CompareDocuments />}
        />

        {/* Quizzes & Flashcards */}
        <Route
          path="/study"
          element={<Study />}
        />

        {/* Shared with me */}
        <Route
          path="/shared"
          element={<SharedList />}
        />

        <Route
          path="/shared/:id"
          element={<SharedViewer />}
        />

        {/* Admin (server enforces the admin role) */}
        <Route
          path="/admin"
          element={<Admin />}
        />

      </Route>


      {/* =========================================
          404
      ========================================= */}

      <Route
        path="*"
        element={<NotFound />}
      />

    </Routes>
  );
};

export default AppRoutes;