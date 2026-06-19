import { describe, it, expect, vi, afterEach } from "vitest";
import { computeBackoffMs } from "../src/retry/backoff";

describe("computeBackoffMs", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("grows exponentially with attempt number (base case, no jitter)", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const d1 = computeBackoffMs(1);
    const d2 = computeBackoffMs(2);
    const d3 = computeBackoffMs(3);
    expect(d1).toBeGreaterThan(0);
    expect(d2).toBeGreaterThan(d1);
    expect(d3).toBeGreaterThan(d2);
  });

  it("applies jitter within +/-20% of the base exponential delay", () => {
    const base = 1000 * 2 ** 1; // attempt 1 base before jitter, per implementation contract
    vi.spyOn(Math, "random").mockReturnValue(1); // max jitter
    const high = computeBackoffMs(1);
    vi.spyOn(Math, "random").mockReturnValue(0); // min jitter
    const low = computeBackoffMs(1);
    expect(high).toBeGreaterThanOrEqual(low);
    expect(low).toBeGreaterThanOrEqual(base * 0.8 - 1);
    expect(high).toBeLessThanOrEqual(base * 1.2 + 1);
  });

  it("never returns a negative or zero delay", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    expect(computeBackoffMs(1)).toBeGreaterThan(0);
  });
});
