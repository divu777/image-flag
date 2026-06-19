import { Link } from "react-router-dom";
import { JobSummary } from "../api/client";

export function JobRow({
  job,
  style,
  onDelete,
}: {
  job: JobSummary;
  style?: React.CSSProperties;
  onDelete: (jobId: string) => void;
}) {
  return (
    <div
      style={{
        ...style,
        display: "flex",
        alignItems: "center",
        gap: "var(--space-3)",
        padding: "var(--space-2) var(--space-3)",
        borderBottom: "1px solid var(--color-border)",
      }}
    >
      <span className={`status-dot status-dot--${job.status}`} />
      <Link to={`/jobs/${job.jobId}`} style={{ flex: 1, color: "var(--color-text-primary)" }}>
        {job.originalFilename}
      </Link>
      {job.flagged && <span className="badge badge-danger">Flagged: {job.flaggedCategory}</span>}
      <span style={{ fontSize: "var(--text-xs)", color: "var(--color-text-secondary)", textTransform: "capitalize" }}>
        {job.status}
      </span>
      <button
        className="secondary"
        style={{ fontSize: "var(--text-xs)" }}
        onClick={() => {
          if (window.confirm(`Delete "${job.originalFilename}"? This can't be undone.`)) {
            onDelete(job.jobId);
          }
        }}
      >
        Delete
      </button>
    </div>
  );
}
