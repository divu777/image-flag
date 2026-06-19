import { useRef, useState } from "react";
import { api } from "../api/client";
import { useJobStore } from "../store/jobStore";

const ALLOWED = ["image/jpeg", "image/png", "image/webp"];

export function UploadButton({ onUploaded }: { onUploaded: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const addUploadedJob = useJobStore((s) => s.addUploadedJob);

  async function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!ALLOWED.includes(file.type)) {
      setError("Only JPG, PNG, and WEBP files are accepted.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("File exceeds the 5MB limit.");
      return;
    }

    setError(null);
    setUploading(true);
    try {
      const res = await api.uploadJob(file);
      addUploadedJob({
        jobId: res.jobId,
        status: res.status as "pending" | "processing" | "succeeded" | "failed",
        createdAt: new Date().toISOString(),
        originalFilename: file.name,
        caption: null,
        labels: null,
        flagged: false,
        flaggedCategory: null,
      });
      onUploaded();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div>
      <button onClick={() => inputRef.current?.click()} disabled={uploading}>
        {uploading ? "Uploading..." : "Upload Image"}
      </button>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={handleChange} />
      {error && <p className="error-text">{error}</p>}
    </div>
  );
}
