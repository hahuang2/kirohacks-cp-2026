// Feature: context-lens, Property 9: Classification correctness

import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { Classifier } from "../components/classifier";
import { ContextChunk, SourceLabel, ClassificationLabel } from "../models/types";
import { ClassificationConfig } from "../models/config";

/**
 * Property-based tests for Classifier (Property 9).
 *
 * **Validates: Requirements 5.1, 5.2, 5.3, 5.4**
 */

const classifier = new Classifier();

// ── Shared arbitraries ──────────────────────────────────────────────

const sourceLabelArb: fc.Arbitrary<SourceLabel> = fc.constantFrom(
  "selection",
  "active_file",
  "open_file"
);

const filePathArb = fc
  .stringOf(fc.constantFrom(..."abcdefghijklmnopqrstuvwxyz".split("")), {
    minLength: 1,
    maxLength: 8,
  })
  .map((name) => `/workspace/${name}.ts`);

const contentArb = fc
  .lorem({ maxCount: 10, mode: "sentences" })
  .filter((s) => s.trim().length > 0);

/** Generate a relevance score in [0.0, 1.0]. */
const relevanceScoreArb = fc.double({ min: 0, max: 1, noNaN: true });

let chunkCounter = 0;

function makeChunk(overrides: {
  content: string;
  filePath: string;
  sourceLabel: SourceLabel;
  relevanceScore: number;
}): ContextChunk {
  chunkCounter++;
  return {
    id: `chunk-${chunkCounter}`,
    sourceLabel: overrides.sourceLabel,
    filePath: overrides.filePath,
    content: overrides.content,
    startLine: 1,
    endLine: 10,
    tokenCount: 10,
    relevanceScore: overrides.relevanceScore,
    classification: null,
  };
}

/** Generate a valid ClassificationConfig where keepThreshold > dropThreshold. */
const validClassificationConfigArb: fc.Arbitrary<ClassificationConfig> = fc
  .tuple(
    fc.double({ min: 0, max: 1, noNaN: true }),
    fc.double({ min: 0, max: 1, noNaN: true })
  )
  .filter(([a, b]) => a !== b)
  .map(([a, b]) => {
    const high = Math.max(a, b);
    const low = Math.min(a, b);
    return {
      keepThreshold: high,
      dropThreshold: low,
    };
  });

/** Generate a chunk with a random relevance score. */
const chunkArb = fc
  .tuple(sourceLabelArb, filePathArb, contentArb, relevanceScoreArb)
  .map(([label, filePath, content, score]) =>
    makeChunk({
      content,
      filePath,
      sourceLabel: label,
      relevanceScore: score,
    })
  );

// ── Property 9: Classification correctness ──────────────────────────

describe("Classifier Property Tests", () => {
  // Feature: context-lens, Property 9: Classification correctness
  /**
   * Property 9: Classification correctness
   *
   * For any ContextChunk with a relevanceScore and any valid ClassificationConfig
   * (where keepThreshold > dropThreshold), the Classifier SHALL assign exactly one
   * ClassificationLabel: "keep" if relevanceScore >= keepThreshold, "drop" if
   * relevanceScore <= dropThreshold, and "compress" otherwise.
   *
   * **Validates: Requirements 5.1, 5.2, 5.3, 5.4**
   */
  it("Property 9: Classification correctness", () => {
    fc.assert(
      fc.property(
        fc.array(chunkArb, { minLength: 1, maxLength: 20 }),
        validClassificationConfigArb,
        (chunks, config) => {
          // Create fresh copies to avoid mutation across runs
          const freshChunks = chunks.map((c) => ({ ...c, classification: null as ClassificationLabel | null }));
          const classified = classifier.classify(freshChunks, config);

          for (const chunk of classified) {
            // Each chunk must have exactly one classification label
            expect(chunk.classification).not.toBeNull();
            expect(["keep", "compress", "drop"]).toContain(chunk.classification);

            // Verify the label matches the threshold rules
            if (chunk.relevanceScore >= config.keepThreshold) {
              expect(chunk.classification).toBe("keep");
            } else if (chunk.relevanceScore <= config.dropThreshold) {
              expect(chunk.classification).toBe("drop");
            } else {
              expect(chunk.classification).toBe("compress");
            }
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});
