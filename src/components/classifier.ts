/**
 * Classifier — assigns keep/compress/drop labels to scored context chunks.
 *
 * Classification rules:
 *  - score >= keepThreshold  → "keep"
 *  - score <= dropThreshold  → "drop"
 *  - otherwise               → "compress"
 *
 * If keepThreshold <= dropThreshold, logs a configuration error and
 * applies default thresholds (0.7 / 0.3).
 *
 * Requirements: 5.1, 5.2, 5.3, 5.4, 5.5
 */

import { ContextChunk, ClassificationLabel } from "../models/types";
import {
  ClassificationConfig,
  DEFAULT_CLASSIFICATION_CONFIG,
} from "../models/config";

/**
 * Classify a single chunk based on its relevanceScore and the thresholds.
 */
function classifyChunk(
  score: number,
  keepThreshold: number,
  dropThreshold: number
): ClassificationLabel {
  if (score >= keepThreshold) {
    return "keep";
  }
  if (score <= dropThreshold) {
    return "drop";
  }
  return "compress";
}

/**
 * Classify context chunks into keep/compress/drop categories.
 *
 * @param chunks - The scored context chunks to classify.
 * @param config - Classification thresholds.
 * @returns The same chunks array with `classification` populated.
 */
export function classify(
  chunks: ContextChunk[],
  config: ClassificationConfig
): ContextChunk[] {
  let { keepThreshold, dropThreshold } = config;

  // Validate thresholds: keepThreshold must be strictly greater than dropThreshold
  if (keepThreshold <= dropThreshold) {
    console.error(
      `Invalid classification thresholds: keepThreshold (${keepThreshold}) <= dropThreshold (${dropThreshold}). Applying defaults (0.7 / 0.3).`
    );
    keepThreshold = DEFAULT_CLASSIFICATION_CONFIG.keepThreshold;
    dropThreshold = DEFAULT_CLASSIFICATION_CONFIG.dropThreshold;
  }

  for (const chunk of chunks) {
    chunk.classification = classifyChunk(
      chunk.relevanceScore,
      keepThreshold,
      dropThreshold
    );
  }

  return chunks;
}

/**
 * Classifier class providing the interface defined in the design document.
 */
export class Classifier {
  /**
   * Classify context chunks into keep/compress/drop categories.
   *
   * @param chunks - The scored context chunks to classify.
   * @param config - Classification thresholds.
   * @returns The chunks with `classification` populated.
   */
  classify(
    chunks: ContextChunk[],
    config: ClassificationConfig
  ): ContextChunk[] {
    return classify(chunks, config);
  }
}
