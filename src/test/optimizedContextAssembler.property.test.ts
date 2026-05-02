// Feature: context-lens, Property 11: Optimized context assembly correctness
// Feature: context-lens, Property 12: Optimized context metrics correctness

import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { OptimizedContextAssembler } from "../components/optimizedContextAssembler";
import { estimate } from "../components/tokenEstimator";
import {
  ContextChunk,
  MemoryBlock,
  SourceLabel,
  ClassificationLabel,
} from "../models/types";

/**
 * Property-based tests for OptimizedContextAssembler (Properties 11 & 12).
 *
 * **Validates: Requirements 7.1, 7.2, 7.4, 7.5**
 */

const assembler = new OptimizedContextAssembler();

// ── Shared arbitraries ──────────────────────────────────────────────

const sourceLabelArb: fc.Arbitrary<SourceLabel> = fc.constantFrom(
  "selection",
  "active_file",
  "open_file"
);

const classificationArb: fc.Arbitrary<ClassificationLabel> = fc.constantFrom(
  "keep",
  "compress",
  "drop"
);

const filePathArb = fc
  .stringOf(fc.constantFrom(..."abcdefghijklmnopqrstuvwxyz".split("")), {
    minLength: 1,
    maxLength: 8,
  })
  .map((name) => `/workspace/${name}.ts`);

const contentArb = fc.oneof(
  fc.constant("some content here"),
  fc.lorem({ maxCount: 10, mode: "sentences" })
);

let chunkCounter = 0;

const chunkArb: fc.Arbitrary<ContextChunk> = fc
  .tuple(
    sourceLabelArb,
    filePathArb,
    contentArb,
    classificationArb,
    fc.double({ min: 0, max: 1, noNaN: true }),
    fc.integer({ min: 1, max: 500 }),
    fc.nat({ max: 100 })
  )
  .map(
    ([label, filePath, content, classification, score, tokenCount, startLine]) => {
      chunkCounter++;
      const endLine = startLine + Math.max(1, content.split("\n").length);
      return {
        id: `chunk-${chunkCounter}`,
        sourceLabel: label,
        filePath,
        content,
        startLine,
        endLine,
        tokenCount,
        relevanceScore: score,
        classification,
      };
    }
  );

const keepChunkArb: fc.Arbitrary<ContextChunk> = chunkArb.map((chunk) => ({
  ...chunk,
  classification: "keep" as ClassificationLabel,
}));

const memoryBlockArb: fc.Arbitrary<MemoryBlock> = fc.record({
  task: fc.oneof(fc.constant(""), fc.lorem({ maxCount: 5, mode: "sentences" })),
  stack: fc.oneof(
    fc.constant(""),
    fc.constantFrom("TypeScript, React", "Python, Django", "Java, Spring")
  ),
  constraints: fc.array(fc.lorem({ maxCount: 3, mode: "sentences" }), {
    minLength: 0,
    maxLength: 3,
  }),
  known_issues: fc.array(fc.lorem({ maxCount: 3, mode: "sentences" }), {
    minLength: 0,
    maxLength: 3,
  }),
});

// ── Property 11: Optimized context assembly correctness ─────────────

describe("OptimizedContextAssembler Property Tests", () => {
  // Feature: context-lens, Property 11: Optimized context assembly correctness
  /**
   * Property 11: Optimized context assembly correctness
   *
   * For any set of classified ContextChunk objects and a MemoryBlock, the
   * OptimizedContextAssembler SHALL produce an OptimizedContext where
   * keptChunks contains exactly the "keep"-classified chunks, ordered by
   * relevanceScore in descending order.
   *
   * **Validates: Requirements 7.1, 7.2**
   */
  it("Property 11: Optimized context assembly correctness", () => {
    fc.assert(
      fc.property(
        fc.array(chunkArb, { minLength: 0, maxLength: 20 }),
        memoryBlockArb,
        fc.integer({ min: 100, max: 10000 }),
        (allChunks, memoryBlock, originalTotalTokens) => {
          // Filter to only "keep" chunks as input
          const keptInputChunks = allChunks.filter(
            (c) => c.classification === "keep"
          );

          const result = assembler.assemble(
            keptInputChunks,
            memoryBlock,
            originalTotalTokens
          );

          // keptChunks should contain exactly the input kept chunks
          expect(result.keptChunks).toHaveLength(keptInputChunks.length);

          // Verify all input chunk IDs are present in the result
          const resultIds = new Set(result.keptChunks.map((c) => c.id));
          for (const chunk of keptInputChunks) {
            expect(resultIds.has(chunk.id)).toBe(true);
          }

          // Verify ordering: relevanceScore descending
          for (let i = 1; i < result.keptChunks.length; i++) {
            expect(result.keptChunks[i - 1].relevanceScore).toBeGreaterThanOrEqual(
              result.keptChunks[i].relevanceScore
            );
          }

          // Memory block should be present
          expect(result.memoryBlock).toEqual(memoryBlock);
        }
      ),
      { numRuns: 100 }
    );
  });

  // ── Property 12: Optimized context metrics correctness ──────────────

  // Feature: context-lens, Property 12: Optimized context metrics correctness
  /**
   * Property 12: Optimized context metrics correctness
   *
   * For any OptimizedContext with a known originalTotalTokens, the totalTokens
   * SHALL equal the sum of the memory block token count and all kept chunk
   * token counts, and the reductionPercentage SHALL equal
   * ((originalTotalTokens - totalTokens) / originalTotalTokens) * 100.
   *
   * **Validates: Requirements 7.4, 7.5**
   */
  it("Property 12: Optimized context metrics correctness", () => {
    fc.assert(
      fc.property(
        fc.array(keepChunkArb, { minLength: 0, maxLength: 15 }),
        memoryBlockArb,
        fc.integer({ min: 100, max: 10000 }),
        (keptChunks, memoryBlock, originalTotalTokens) => {
          const result = assembler.assemble(
            keptChunks,
            memoryBlock,
            originalTotalTokens
          );

          // Compute expected memory block tokens
          const expectedMemoryBlockTokens = estimate(
            JSON.stringify(memoryBlock)
          );

          // Compute expected kept chunk tokens
          const expectedKeptChunkTokens = keptChunks.reduce(
            (sum, c) => sum + c.tokenCount,
            0
          );

          const expectedTotalTokens =
            expectedMemoryBlockTokens + expectedKeptChunkTokens;

          // totalTokens should equal memory block tokens + kept chunk tokens
          expect(result.totalTokens).toBe(expectedTotalTokens);

          // reductionPercentage should match the formula
          const expectedReduction =
            ((originalTotalTokens - expectedTotalTokens) /
              originalTotalTokens) *
            100;

          expect(result.reductionPercentage).toBeCloseTo(expectedReduction, 10);

          // originalTotalTokens should be preserved
          expect(result.originalTotalTokens).toBe(originalTotalTokens);
        }
      ),
      { numRuns: 100 }
    );
  });
});
