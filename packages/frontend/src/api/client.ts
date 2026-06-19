const API_BASE = import.meta.env.VITE_API_URL ?? "http://localhost:3000";

export interface JobSummary {
  jobId: string;
  status: "pending" | "processing" | "succeeded" | "failed";
  createdAt: string;
  originalFilename: string;
  caption: string | null;
  labels: string[] | null;
  flagged: boolean;
  flaggedCategory: string | null;
}

export interface JobDetail extends JobSummary {
  imageUrl: string;
  errorMessage: string | null;
}

let accessToken: string | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: "include",
    headers: {
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(options.headers ?? {}),
    },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(body.error ?? "Request failed");
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export const api = {
  signup: (email: string, password: string) =>
    request<{ accessToken: string; userId: string; email: string }>("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    }),

  login: (email: string, password: string) =>
    request<{ accessToken: string; userId: string; email: string }>("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    }),

  logout: () => request<void>("/api/auth/logout", { method: "POST" }),

  refresh: () =>
    request<{ accessToken: string; userId: string; email: string }>("/api/auth/refresh", { method: "POST" }),

  uploadJob: (file: File) => {
    const form = new FormData();
    form.append("image", file);
    return request<{ jobId: string; status: string }>("/api/jobs", { method: "POST", body: form });
  },

  listJobs: (params: { status?: string; cursor?: string; flagged?: boolean } = {}) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set("status", params.status);
    if (params.cursor) qs.set("cursor", params.cursor);
    if (params.flagged) qs.set("flagged", "true");
    return request<{ items: JobSummary[]; nextCursor: string | null }>(`/api/jobs?${qs.toString()}`);
  },

  getJob: (jobId: string) => request<JobDetail>(`/api/jobs/${jobId}`),

  retryJob: (jobId: string) => request<{ jobId: string; status: string }>(`/api/jobs/${jobId}/retry`, { method: "POST" }),

  deleteJob: (jobId: string) => request<void>(`/api/jobs/${jobId}`, { method: "DELETE" }),

  streamUrl: () => `${API_BASE}/api/jobs/stream?token=${encodeURIComponent(accessToken ?? "")}`,
};
