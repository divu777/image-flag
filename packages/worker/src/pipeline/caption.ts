import fetch from "node-fetch";
import { RetryableError, NonRetryableError } from "@media-pipeline/shared";

// HF retired the old serverless "api-inference.huggingface.co" endpoint and
// dropped support for single-purpose captioning models (e.g. BLIP) on its
// Inference Providers marketplace entirely. Captioning now goes through the
// OpenAI-compatible chat-completions router instead, prompting a small
// vision-language model. Picked for being a non-"thinking" model with a
// live, fast provider — the larger flagship VLMs available emit lengthy
// chain-of-thought before any answer and routinely hit gateway timeouts.
const HF_ROUTER_URL = "https://router.huggingface.co/v1/chat/completions";
const CAPTION_MODEL = "Qwen/Qwen3-VL-8B-Instruct";
const CAPTION_PROMPT = "Describe this image in one short sentence, under 15 words.";

const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

function guessMimeType(objectPath: string): string {
  const ext = objectPath.split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXTENSION[ext] ?? "image/jpeg";
}

export function makeCaption(hfApiToken: string, downloadImageBytes: (objectPath: string) => Promise<Buffer>) {
  return async (objectPath: string): Promise<string> => {
    const imageBytes = await downloadImageBytes(objectPath);
    const dataUrl = `data:${guessMimeType(objectPath)};base64,${imageBytes.toString("base64")}`;

    const response = await fetch(HF_ROUTER_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${hfApiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: CAPTION_MODEL,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: CAPTION_PROMPT },
              { type: "image_url", image_url: { url: dataUrl } },
            ],
          },
        ],
        max_tokens: 60,
      }),
    });

    if (response.status === 503 || response.status === 429) {
      // Cold-loading or momentarily overloaded provider.
      throw new RetryableError(`Hugging Face captioning unavailable (status ${response.status})`);
    }
    if (response.status >= 500) {
      throw new RetryableError(`Hugging Face captioning failed with status ${response.status}`);
    }
    if (!response.ok) {
      throw new NonRetryableError(`Hugging Face captioning rejected request: ${response.status}`);
    }

    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const caption = data.choices?.[0]?.message?.content?.trim();
    if (!caption) {
      throw new NonRetryableError("Hugging Face response missing caption content");
    }
    return caption;
  };
}
