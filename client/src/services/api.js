
import axios from "axios";
import { auth } from "../firebase";
import { clearActiveChatId } from "../utils/chatSession";

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000/api";

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 60000,
  headers: {
    Accept: "application/json",
  },
});

// Attach Firebase authentication token
api.interceptors.request.use(
  async (config) => {
    try {
      const user = auth.currentUser;

      if (user) {
        const token = await user.getIdToken();

        config.headers = config.headers || {};
        config.headers.Authorization = `Bearer ${token}`;
      }

      return config;
    } catch (error) {
      console.error("Failed to attach Firebase token:", error);
      return Promise.reject(error);
    }
  },
  (error) => Promise.reject(error)
);

// Handle API responses and errors
api.interceptors.response.use(
  (response) => response,

  (error) => {
    console.error("API request failed:", {
      url: error.config?.url,
      method: error.config?.method,
      baseURL: API_BASE_URL,
      status: error.response?.status,
      response: error.response?.data,
      message: error.message,
    });

    let message = "Something went wrong.";

    if (error.response) {
      if (error.response.status === 401) {
        clearActiveChatId();
      }

      message =
        error.response.data?.message ||
        error.response.data?.error ||
        `Request failed with status ${error.response.status}`;
    } else if (error.code === "ECONNABORTED") {
      message = "Request timed out. Please try again.";
    } else if (error.message === "Network Error") {
      message =
        "Cannot connect to the MindVault server. Please check your internet connection or try again later.";
    } else {
      message = error.message || message;
    }

    const customError = new Error(message);

    customError.status = error.response?.status;
    customError.response = error.response;
    customError.originalError = error;

    return Promise.reject(customError);
  }
);

export default api;
