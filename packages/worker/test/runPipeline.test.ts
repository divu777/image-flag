import { describe, it, expect, vi } from "vitest";
import { runPipeline } from "../src/pipeline/runPipeline";
import { RetryableError, NonRetryableError } from "@media-pipeline/shared";

function makeClients(overrides: Partial<{
  checkSafety: any;
  detectLabels: any;
  caption: any;
}> = {}) {
  return {
    checkSafety: vi.fn().mockResolvedValue({ flagged: false, category: null }),
    detectLabels: vi.fn().mockResolvedValue(["cat", "indoor"]),
    caption: vi.fn().mockResolvedValue("a cat sitting on a windowsill"),
    ...overrides,
  };
}

describe("runPipeline", () => {
  it("stops after safety check when content is flagged — labels/caption never called", async () => {
    const clients = makeClients({
      checkSafety: vi.fn().mockResolvedValue({ flagged: true, category: "ADULT" }),
    });

    const result = await runPipeline("gs://bucket/object.jpg", clients);

    expect(result).toEqual({
      flagged: true,
      flaggedCategory: "ADULT",
      caption: null,
      labels: null,
    });
    expect(clients.detectLabels).not.toHaveBeenCalled();
    expect(clients.caption).not.toHaveBeenCalled();
  });

  it("runs labels and captioning when content is safe", async () => {
    const clients = makeClients();

    const result = await runPipeline("gs://bucket/object.jpg", clients);

    expect(result).toEqual({
      flagged: false,
      flaggedCategory: null,
      caption: "a cat sitting on a windowsill",
      labels: ["cat", "indoor"],
    });
    expect(clients.detectLabels).toHaveBeenCalledWith("gs://bucket/object.jpg");
    expect(clients.caption).toHaveBeenCalledWith("gs://bucket/object.jpg");
  });

  it("wraps a transient stage failure (e.g. network timeout) as RetryableError", async () => {
    const clients = makeClients({
      checkSafety: vi.fn().mockRejectedValue(new Error("ETIMEDOUT")),
    });

    await expect(runPipeline("gs://bucket/object.jpg", clients)).rejects.toBeInstanceOf(
      RetryableError
    );
  });

  it("wraps a non-retryable stage failure (e.g. malformed image) as NonRetryableError", async () => {
    const malformed = new NonRetryableError("invalid image format");
    const clients = makeClients({
      checkSafety: vi.fn().mockRejectedValue(malformed),
    });

    await expect(runPipeline("gs://bucket/object.jpg", clients)).rejects.toBeInstanceOf(
      NonRetryableError
    );
  });
});
