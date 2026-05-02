import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { ChunkSerializer, MemoryBlockSerializer } from "../components/serializers";
import type { ContextChunk, MemoryBlock, SourceLabel, ClassificationLabel } from "../models/types";

// --- Arbitraries ---

const sourceLabelArb: fc.Arbitrary<SourceLabel> = fc.constantFrom(
  "selection" as const,
  "active_file" as const,
  "open_file" as const
);

const classificationLabelArb: fc.Arbitrary<ClassificationLabel | null> = fc.constantFrom(
  null,
  "keep" as const,
  "compress" as const,
  "drop" as const
);

const contextChunkArb: fc.Arbitrary<ContextChunk> = fc.record({
  id: fc.string({ minLength: 1 }),
  sourceLabel: sourceLabelArb,
  filePath: fc.string({ minLength: 1 }),
  content: fc.string(),
  startLine: fc.nat(),
  endLine: fc.nat(),
  tokenCount: fc.nat(),
  relevanceScore: fc.double({ min: 0, max: 1, noNaN: true }),
  classification: classificationLabelArb,
});

const memoryBlockArb: fc.Arbitrary<MemoryBlock> = fc.record({
  task: fc.string(),
  stack: fc.string(),
  constraints: fc.array(fc.string()),
  known_issues: fc.array(fc.string()),
});

// Feature: context-lens, Property 13: ContextChunk serialization round-trip
describe("Property 13: ContextChunk serialization round-trip", () => {
  /**
   * Validates: Requirements 13.1, 13.2, 13.3
   *
   * For any valid ContextChunk object, serializing it to JSON and then
   * deserializing the JSON back SHALL produce an object equivalent to
   * the original ContextChunk.
   */
  it("deserialize(serialize(chunk)) produces an equivalent object", () => {
    fc.assert(
      fc.property(contextChunkArb, (chunk) => {
        const serialized = ChunkSerializer.serialize(chunk);
        const deserialized = ChunkSerializer.deserialize(serialized);
        expect(deserialized).toEqual(chunk);
      }),
      { numRuns: 100 }
    );
  });
});

// Feature: context-lens, Property 14: MemoryBlock serialization round-trip
describe("Property 14: MemoryBlock serialization round-trip", () => {
  /**
   * Validates: Requirements 14.1, 14.2, 14.3
   *
   * For any valid MemoryBlock object, serializing it to JSON and then
   * deserializing the JSON back SHALL produce an object equivalent to
   * the original MemoryBlock.
   */
  it("deserialize(serialize(block)) produces an equivalent object", () => {
    fc.assert(
      fc.property(memoryBlockArb, (block) => {
        const serialized = MemoryBlockSerializer.serialize(block);
        const deserialized = MemoryBlockSerializer.deserialize(serialized);
        expect(deserialized).toEqual(block);
      }),
      { numRuns: 100 }
    );
  });
});
