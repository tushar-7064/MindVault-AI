
import api from "./api";

export async function compareDocuments(documentAId, documentBId) {
  const response = await api.post(
    "/compare",
    {
      documentAId,
      documentBId,
    },
    {
      timeout: 120000, // 2 minutes for deep AI comparison
    }
  );

  return response.data;
}
