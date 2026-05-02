// Feature: context-lens, Property 10: Memory block structure validity

import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { MemoryBlockGenerator } from "../components/memoryBlockGenerator";
import { ContextChunk, SourceLabel, ClassificationLabel } from "../models/types";

/**
 * Property-based tests for MemoryBlockGenerator (Property 10).
 *
 * **Validates: Requirements 6.2, 6.6**
 */

const generator = new MemoryBlockGenerator();

// ── Shared arbitraries ──────────────────────────────────────────────

const sourceLabelArb: fc.Arbitrary<SourceLabel> = fc.constantFrom(
  "selection",
  "active_file",
  "open_file"
);

const classificationArb: fc.Arbitrary<ClassificationLabel> = fc.constantFrom(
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
  fc.constant(""),
  fc.lorem({ maxCount: 10, mode: "sentences" }),
  // Include content with tech keywords and patterns sometimes
  fc.constantFrom(
    "Using TypeScript and React for the frontend.",
    "This must not exceed the rate limit.",
    "TODO: fix the bug in authentication.",
    "FIXME: handle edge case for empty input.",
    "The system should not allow unauthorized access.",
    "We require PostgreSQL for the database layer.",
    "HACK: temporary workaround for issue #42."
  )
);

let chunkCounter = 0;

const chunkArb: fc.Arbitrary<ContextChunk> = fc
  .tuple(
    sourceLabelArb,
    filePathArb,
    contentArb,
    classificationArb,
    fc.double({ min: 0, max: 1, noNaN: true }),
    fc.nat({ max: 500 }),
    fc.nat({ max: 100 })
  )
  .map(([label, filePath, content, classification, score, tokenCount, startLine]) => {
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
  });

// ── Property 10: Memory block structure validity ────────────────────

describe("MemoryBlockGenerator Property Tests", () => {
  // Feature: context-lens, Property 10: Memory block structure validity
  /**
   * Property 10: Memory block structure validity
   *
   * For any set of ContextChunk objects (including an empty set), the
   * MemoryBlockGenerator SHALL produce a MemoryBlock where `task` is a string,
   * `stack` is a string, `constraints` is an array of strings, and
   * `known_issues` is an array of strings — none of which are null or undefined.
   *
   * **Validates: Requirements 6.2, 6.6**
   */
  it("Property 10: Memory block structure validity", () => {
    fc.assert(
      fc.property(
        fc.array(chunkArb, { minLength: 0, maxLength: 20 }),
        (chunks) => {
          const block = generator.generate(chunks);

          // task must be a string, not null or undefined
          expect(block.task).toBeDefined();
          expect(block.task).not.toBeNull();
          expect(typeof block.task).toBe("string");

          // stack must be a string, not null or undefined
          expect(block.stack).toBeDefined();
          expect(block.stack).not.toBeNull();
          expect(typeof block.stack).toBe("string");

          // constraints must be an array of strings, not null or undefined
          expect(block.constraints).toBeDefined();
          expect(block.constraints).not.toBeNull();
          expect(Array.isArray(block.constraints)).toBe(true);
          for (const c of block.constraints) {
            expect(typeof c).toBe("string");
          }

          // known_issues must be an array of strings, not null or undefined
          expect(block.known_issues).toBeDefined();
          expect(block.known_issues).not.toBeNull();
          expect(Array.isArray(block.known_issues)).toBe(true);
          for (const issue of block.known_issues) {
            expect(typeof issue).toBe("string");
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});
