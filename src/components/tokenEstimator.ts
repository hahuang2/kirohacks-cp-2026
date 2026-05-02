/**
 * TokenEstimator — approximates token counts locally without external API calls.
 *
 * Uses a lightweight heuristic: split on whitespace and punctuation boundaries,
 * count subword units, and apply a ~1.3x multiplier to approximate subword
 * tokenization used by LLMs.
 *
 * Targets within 10% accuracy of actual tokenizer output for English and code.
 * Operates entirely locally — no external API calls.
 *
 * Requirements: 3.1, 3.2, 3.3, 3.4, 15.2
 */

import { ContextChunk } from "../models/types";

/**
 * Estimate the token count for a piece of text using a local heuristic.
 *
 * The heuristic splits text on whitespace and punctuation boundaries to
 * produce subword-like units, then applies a ~1.3x multiplier to account
 * for BPE-style subword tokenization.
 */
export function estimate(text: string): number {
  if (!text || text.trim().length === 0) {
    return 0;
  }

  // Split on whitespace and punctuation boundaries to approximate subword tokens.
  // This regex splits on whitespace runs and common punctuation characters,
  // keeping the punctuation as separate tokens (similar to how BPE tokenizers work).
  const tokens = text.split(/\s+|(?=[{}()\[\]<>:;,.!?@#$%^&*+=|/\\~`"'-])|(?<=[{}()\[\]<>:;,.!?@#$%^&*+=|/\\~`"'-])/).filter(
    (t) => t.length > 0
  );

  return Math.ceil(tokens.length * 1.3);
}

/**
 * Populate the `tokenCount` field on each chunk using the local heuristic.
 *
 * Returns the same chunks array with `tokenCount` values set.
 */
export function estimateChunks(chunks: ContextChunk[]): ContextChunk[] {
  for (const chunk of chunks) {
    chunk.tokenCount = estimate(chunk.content);
  }
  return chunks;
}

/**
 * Compute the total token count across all chunks.
 *
 * Returns the sum of all individual chunk `tokenCount` values.
 */
export function totalTokens(chunks: ContextChunk[]): number {
  return chunks.reduce((sum, chunk) => sum + chunk.tokenCount, 0);
}

/**
 * TokenEstimator class providing the interface defined in the design document.
 */
export class TokenEstimator {
  /**
   * Estimate the token count for a piece of text.
   */
  estimate(text: string): number {
    return estimate(text);
  }

  /**
   * Populate the `tokenCount` field on each chunk.
   * Returns the chunks with `tokenCount` populated.
   */
  estimateChunks(chunks: ContextChunk[]): ContextChunk[] {
    return estimateChunks(chunks);
  }

  /**
   * Compute the total token count across all chunks.
   */
  totalTokens(chunks: ContextChunk[]): number {
    return totalTokens(chunks);
  }
}
