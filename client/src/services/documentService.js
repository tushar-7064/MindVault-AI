import api from "./api";

/* =========================================================
   LIST DOCUMENTS
========================================================= */

export const listDocuments = (page = 1, limit = 20) =>
  api
    .get(`/documents?page=${page}&limit=${limit}`)
    .then((response) => response.data.data);

/* =========================================================
   GET DOCUMENT
========================================================= */

export const getDocument = (id) =>
  api
    .get(`/documents/${id}`)
    .then((response) => response.data.data);

/* =========================================================
   UPLOAD DOCUMENT
========================================================= */

export const uploadDocument = async (file, onProgress) => {
  if (!file) {
    throw new Error("No file selected");
  }

  const formData = new FormData();

  formData.append("file", file);

  console.log("=================================");
  console.log("📤 Uploading document...");
  console.log("📄 File:", file.name);
  console.log("📦 Size:", file.size);
  console.log("📋 Type:", file.type);
  console.log("=================================");

  try {
    const response = await api.post(
      "/documents",
      formData,
      {
        /*
         * IMPORTANT:
         * Do NOT manually set Content-Type.
         *
         * Browser/Axios will automatically generate:
         *
         * multipart/form-data;
         * boundary=-------------------------
         */

        onUploadProgress: (event) => {
          if (
            event.lengthComputable &&
            event.total &&
            onProgress
          ) {
            const progress = Math.round(
              (event.loaded * 100) / event.total
            );

            onProgress(progress);
          }
        },
      }
    );

    console.log("=================================");
    console.log("✅ Document upload successful");
    console.log("Response:", response.data);
    console.log("=================================");

    return response.data.data;
  } catch (error) {
    console.error("=================================");
    console.error("❌ Document upload failed");
    console.error("Error:", error);
    console.error(
      "Response:",
      error.response?.data
    );
    console.error(
      "Status:",
      error.response?.status
    );
    console.error("=================================");

    throw error;
  }
};

/* =========================================================
   DELETE DOCUMENT
========================================================= */

export const deleteDocument = (id) =>
  api
    .delete(`/documents/${id}`)
    .then((response) => response.data);