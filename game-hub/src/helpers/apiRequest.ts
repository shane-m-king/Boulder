export interface ApiResponse<T> {
  success: boolean;
  message?: string;
  error?: string;
  data?: T;
}

// Fired when the server no longer accepts the login; AuthContext listens for it
export const SESSION_EXPIRED_EVENT = "boulder:session-expired";

export async function apiRequest<T>(
  url: string,
  options?: RequestInit
): Promise<T> {
  const res = await fetch(url, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers || {}),
    },
  });

  if (res.status === 401) window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));

  let json: ApiResponse<T>;
  try {
    json = await res.json();
  } catch {
    // Non-JSON response (e.g. an HTML error page from the server)
    throw new Error(`Request failed with status ${res.status}`);
  }

  if (!res.ok || !json.success) {
    throw new Error(json.error || json.message || "Request failed");
  }

  return json.data as T;
}
