import { useEffect, useState } from "react";
import { useJobStore, Tab } from "../store/jobStore";
import { useAuthStore } from "../store/authStore";
import { JobList } from "../components/JobList";
import { UploadButton } from "../components/UploadButton";
import { api } from "../api/client";

const TABS: { key: Tab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "processing", label: "Processing" },
  { key: "succeeded", label: "Success" },
  { key: "failed", label: "Failed" },
  { key: "flagged", label: "Flagged" },
];

export function Dashboard() {
  const [activeTab, setActiveTab] = useState<Tab>("all");
  const tabs = useJobStore((s) => s.tabs);
  const fetchTab = useJobStore((s) => s.fetchTab);
  const connectSse = useJobStore((s) => s.connectSse);
  const removeJob = useJobStore((s) => s.removeJob);
  const logout = useAuthStore((s) => s.logout);
  const email = useAuthStore((s) => s.email);

  useEffect(() => {
    const disconnect = connectSse();
    return disconnect;
  }, [connectSse]);

  useEffect(() => {
    TABS.forEach((t) => fetchTab(t.key, { reset: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const current = tabs[activeTab];

  async function handleDelete(jobId: string) {
    await api.deleteJob(jobId);
    removeJob(jobId);
  }

  return (
    <div style={{ maxWidth: 800, margin: "var(--space-10) auto", padding: "0 var(--space-4)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1>Your Uploads</h1>
        <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
          <span style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-sm)" }}>{email}</span>
          <button className="secondary" onClick={() => logout()}>
            Log out
          </button>
        </div>
      </div>

      <UploadButton
        onUploaded={() => {
          fetchTab("all", { reset: true });
          fetchTab("processing", { reset: true });
        }}
      />

      <div
        style={{
          display: "flex",
          gap: "var(--space-4)",
          margin: "var(--space-4) 0",
          borderBottom: "1px solid var(--color-border)",
        }}
      >
        {TABS.map((t) => (
          <button
            key={t.key}
            className={`tab ${activeTab === t.key ? "active" : ""}`}
            onClick={() => setActiveTab(t.key)}
          >
            {t.label} ({tabs[t.key].items.length})
          </button>
        ))}
      </div>

      <div className="card" style={{ padding: 0 }}>
        <JobList
          items={current.items}
          hasMore={Boolean(current.nextCursor)}
          onLoadMore={() => fetchTab(activeTab)}
          onDelete={handleDelete}
        />
      </div>
    </div>
  );
}
