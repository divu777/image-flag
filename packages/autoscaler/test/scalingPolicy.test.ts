import { describe, it, expect } from "vitest";
import { decideWorkerCount } from "../src/scalingPolicy";

describe("decideWorkerCount", () => {
  it("stays at the minimum when the queue is empty or shallow", () => {
    expect(decideWorkerCount(0)).toBe(1);
    expect(decideWorkerCount(5)).toBe(1);
  });

  it("scales up proportionally to queue depth", () => {
    expect(decideWorkerCount(21)).toBe(2);
    expect(decideWorkerCount(45)).toBe(3);
  });

  it("caps out at maxWorkers under heavy load", () => {
    expect(decideWorkerCount(10_000)).toBe(5);
  });

  it("respects custom policy options", () => {
    expect(decideWorkerCount(50, { messagesPerWorker: 10, minWorkers: 2, maxWorkers: 4 })).toBe(4);
  });
});
