import { ImageAnnotatorClient } from "@google-cloud/vision";
import { RetryableError, NonRetryableError } from "@media-pipeline/shared";

const FLAGGED_LIKELIHOODS = new Set(["LIKELY", "VERY_LIKELY"]);

export function makeCheckSafety(visionClient: ImageAnnotatorClient, bucket: string) {
  return async (objectPath: string): Promise<{ flagged: boolean; category: string | null }> => {
    let result;
    try {
      [result] = await visionClient.safeSearchDetection(`gs://${bucket}/${objectPath}`);
    } catch (err) {
      throw new RetryableError(`Vision SafeSearch call failed: ${(err as Error).message}`);
    }

    const annotation = result.safeSearchAnnotation;
    if (!annotation) {
      throw new NonRetryableError("Vision returned no SafeSearch annotation");
    }

    const categories: Array<[string, string | null | undefined]> = [
      ["ADULT", annotation.adult as string | null | undefined],
      ["VIOLENCE", annotation.violence as string | null | undefined],
      ["RACY", annotation.racy as string | null | undefined],
      ["MEDICAL", annotation.medical as string | null | undefined],
      ["SPOOF", annotation.spoof as string | null | undefined],
    ];

    const flaggedEntry = categories.find(([, likelihood]) =>
      likelihood ? FLAGGED_LIKELIHOODS.has(likelihood) : false
    );

    return {
      flagged: Boolean(flaggedEntry),
      category: flaggedEntry ? flaggedEntry[0] : null,
    };
  };
}
