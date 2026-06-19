export interface ScalingPolicyOptions {
  messagesPerWorker: number;
  minWorkers: number;
  maxWorkers: number;
}

export const DEFAULT_POLICY: ScalingPolicyOptions = {
  messagesPerWorker: 20,
  minWorkers: 1,
  maxWorkers: 5,
};

export function decideWorkerCount(
  messagesReady: number,
  policy: ScalingPolicyOptions = DEFAULT_POLICY
): number {
  const desired = Math.ceil(messagesReady / policy.messagesPerWorker);
  return Math.min(policy.maxWorkers, Math.max(policy.minWorkers, desired));
}
