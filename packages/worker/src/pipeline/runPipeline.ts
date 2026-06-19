import { PipelineResult, RetryableError, NonRetryableError } from "@media-pipeline/shared";

export interface PipelineClients {
  checkSafety: (objectPath: string) => Promise<{ flagged: boolean; category: string | null }>;
  detectLabels: (objectPath: string) => Promise<string[]>;
  caption: (objectPath: string) => Promise<string>;
}

async function callStage<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof NonRetryableError || err instanceof RetryableError) {
      throw err;
    }
    throw new RetryableError(err instanceof Error ? err.message : String(err));
  }
}

export async function runPipeline(
  objectPath: string,
  clients: PipelineClients
): Promise<PipelineResult> {
  const safety = await callStage(() => clients.checkSafety(objectPath));

  if (safety.flagged) {
    return {
      flagged: true,
      flaggedCategory: safety.category,
      caption: null,
      labels: null,
    };
  }

  const labels = await callStage(() => clients.detectLabels(objectPath));
  const caption = await callStage(() => clients.caption(objectPath));

  return {
    flagged: false,
    flaggedCategory: null,
    caption,
    labels,
  };
}
