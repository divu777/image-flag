import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { api, JobDetail as JobDetailType } from "../api/client";

export function JobDetail() {
  const { jobId } = useParams<{ jobId: string }>();
  const [job, setJob] = useState<JobDetailType | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    if (!jobId) return;
    try {
      setJob(await api.getJob(jobId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load job");
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId]);

  async function handleRetry() {
    if (!jobId) return;
    await api.retryJob(jobId);
    await load();
  }

  if (error) return <p className="error-text">{error}</p>;
  if (!job) return <p>Loading...</p>;

  return (
    <div className="card" style={{ maxWidth: 600, margin: "var(--space-10) auto" }}>
      <Link to="/">&larr; Back to dashboard</Link>
      <h1>{job.originalFilename}</h1>
      <p style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
        Status: <strong style={{ color: "var(--color-text-primary)" }}>{job.status}</strong>
        {job.flagged && <span className="badge badge-danger">Flagged: {job.flaggedCategory}</span>}
      </p>
      <img
        src={job.imageUrl}
        alt={job.originalFilename}
        style={{ maxWidth: "100%", borderRadius: "var(--radius-md)", border: "1px solid var(--color-border)" }}
      />
      {job.caption && (
        <p>
          <strong style={{ color: "var(--color-text-primary)" }}>Caption:</strong> {job.caption}
        </p>
      )}
      {job.labels && (
        <p>
          <strong style={{ color: "var(--color-text-primary)" }}>Labels:</strong> {job.labels.join(", ")}
        </p>
      )}
      {job.status === "failed" && (
        <>
          <p className="error-text">{job.errorMessage}</p>
          <button onClick={handleRetry}>Retry</button>
        </>
      )}
    </div>
  );
}
