import { ImageAnnotatorClient } from "@google-cloud/vision";
import { RetryableError } from "@media-pipeline/shared";

const MIN_SCORE = 0.5;

export function makeDetectLabels(visionClient: ImageAnnotatorClient, bucket: string) {
  return async (objectPath: string): Promise<string[]> => {
    let result;
    try {
      [result] = await visionClient.labelDetection(`gs://${bucket}/${objectPath}`);
    } catch (err) {
      throw new RetryableError(`Vision label detection failed: ${(err as Error).message}`);
    }

    return (result.labelAnnotations ?? [])
      .filter((label) => (label.score ?? 0) >= MIN_SCORE)
      .map((label) => label.description ?? "")
      .filter(Boolean);
  };
}
