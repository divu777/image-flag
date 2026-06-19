import { describe, it, expect, vi, beforeEach } from "vitest";
import { handleJobMessage } from "../src/consumer";
import { RetryableError, NonRetryableError, MAX_ATTEMPTS } from "@media-pipeline/shared";

function makeDeps(overrides: Partial<any> = {}) {
  return {
    runPipeline: vi.fn().mockResolvedValue({
      flagged: false,
      flaggedCategory: null,
      caption: "a dog",
      labels: ["dog"],
    }),
    saveResult: vi.fn().mockResolvedValue(undefined),
    markProcessing: vi.fn().mockResolvedValue(undefined),
    markFailed: vi.fn().mockResolvedValue(undefined),
    incrementAttempt: vi.fn().mockResolvedValue(undefined),
    publishRetry: vi.fn().mockResolvedValue(undefined),
    publishToDlq: vi.fn().mockResolvedValue(undefined),
    getObjectPath: vi.fn().mockResolvedValue("users/u1/job1.jpg"),
    ...overrides,
  };
}

describe("handleJobMessage", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("on success: marks processing, runs pipeline, saves result, never retries", async () => {
    const deps = makeDeps();
    await handleJobMessage({ jobId: "job1", attempt: 0 }, deps);

    expect(deps.markProcessing).toHaveBeenCalledWith("job1");
    expect(deps.saveResult).toHaveBeenCalledWith("job1", expect.objectContaining({ caption: "a dog" }));
    expect(deps.publishRetry).not.toHaveBeenCalled();
    expect(deps.markFailed).not.toHaveBeenCalled();
  });

  it("on RetryableError below max attempts: increments attempt and schedules a retry", async () => {
    const deps = makeDeps({
      runPipeline: vi.fn().mockRejectedValue(new RetryableError("timeout")),
    });

    await handleJobMessage({ jobId: "job1", attempt: 0 }, deps);

    expect(deps.incrementAttempt).toHaveBeenCalledWith("job1");
    expect(deps.publishRetry).toHaveBeenCalledWith("job1", 1);
    expect(deps.markFailed).not.toHaveBeenCalled();
  });

  it("on RetryableError at max attempts: marks failed and publishes to DLQ instead of retrying again", async () => {
    const deps = makeDeps({
      runPipeline: vi.fn().mockRejectedValue(new RetryableError("timeout")),
    });

    await handleJobMessage({ jobId: "job1", attempt: MAX_ATTEMPTS - 1 }, deps);

    expect(deps.publishRetry).not.toHaveBeenCalled();
    expect(deps.publishToDlq).toHaveBeenCalledWith("job1");
    expect(deps.markFailed).toHaveBeenCalledWith("job1", "timeout");
  });

  it("on NonRetryableError: marks failed immediately without consuming a retry attempt", async () => {
    const deps = makeDeps({
      runPipeline: vi.fn().mockRejectedValue(new NonRetryableError("bad image")),
    });

    await handleJobMessage({ jobId: "job1", attempt: 0 }, deps);

    expect(deps.incrementAttempt).not.toHaveBeenCalled();
    expect(deps.publishRetry).not.toHaveBeenCalled();
    expect(deps.markFailed).toHaveBeenCalledWith("job1", "bad image");
  });
});
