// Feature: context-lens, Property 3: Token estimation consistency

import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { estimateChunks, totalTokens } from "../components/tokenEstimator";
import { ContextChunk, SourceLabel } from "../models/types";

/**
 * Property-based test: Token estimation consistency (Property 3)
 *
 * For any non-empty set of ContextChunk objects, the TokenEstimator SHALL
 * assign a tokenCount greater than zero to each chunk, and the total token
 * count SHALL equal the sum of all individual chunk tokenCount values.
 *
 * **Validates: Requirements 3.1, 3.2**
 */

/** Arbitrary for source labels. */
const sourceLabelArb: fc.Arbitrary<SourceLabel> = fc.constantFrom(
  "selection",
  "active_file",
  "open_file"
);

/** Arbitrary for file paths. */
const filePathArb = fc
  .tuple(
    fc.stringOf(fc.constantFrom(...("abcdefghijklmnopqrstuvwxyz".split(""))), {
      minLength: 1,
      maxLength: 10,
    }),
    fc.constantFrom(".ts", ".js", ".py", ".md", ".txt")
  )
  .map(([name, ext]) => `/workspace/${name}${ext}`);

/**
 * Arbitrary for non-empty content strings.
 * Uses fc.lorem() to generate realistic multi-word content that is guaranteed non-empty.
 */
const nonEmptyContentArb = fc
  .lorem({ maxCount: 30, mode: "sentences" })
  .filter((s) => s.trim().length > 0);

/** Arbitrary for a ContextChunk with non-empty content. */
const contextChunkArb: fc.Arbitrary<ContextChunk> = fc
  .tuple(
    sourceLabelArb,
    filePathArb,
    nonEmptyContentArb,
    fc.nat({ max: 500 }),
    fc.nat({ max: 500 })
  )
  .map(([sourceLabel, filePath, content, startLine, lineSpan]) => ({
    id: `${filePath}:${startLine + 1}-${startLine + 1 + lineSpan}`,
    sourceLabel,
    filePath,
    content,
    startLine: startLine + 1,
    endLine: startLine + 1 + lineSpan,
    tokenCount: 0,
    relevanceScore: 0,
    classification: null,
  }));

/** Arbitrary for a non-empty array of ContextChunks. */
const contextChunksArb = fc.array(contextChunkArb, {
  minLength: 1,
  maxLength: 10,
});

describe("TokenEstimator Property Tests", () => {
  it("Property 3: Token estimation consistency", () => {
    fc.assert(
      fc.property(contextChunksArb, (chunks) => {
        // Run estimateChunks to populate tokenCount on each chunk
        const estimated = estimateChunks(chunks);

        // 1. Each chunk has tokenCount > 0 (content is non-empty)
        for (const chunk of estimated) {
          expect(chunk.tokenCount).toBeGreaterThan(0);
        }

        // 2. totalTokens equals the sum of individual tokenCount values
        const expectedSum = estimated.reduce(
          (sum, chunk) => sum + chunk.tokenCount,
          0
        );
        expect(totalTokens(estimated)).toBe(expectedSum);
      }),
      { numRuns: 100 }
    );
  });
});
