import { prepareReview } from "./review-package";
import type { ReviewRequest } from "./review-delivery";

async function reply(request: ReviewRequest): Promise<void> {
  const result = await prepareReview(request);
  self.postMessage(result, {
    transfer: "bytes" in result && result.bytes ? [result.bytes.buffer] : [],
  });
}

self.addEventListener("message", (event: MessageEvent<ReviewRequest>): void => {
  void reply(event.data);
});
