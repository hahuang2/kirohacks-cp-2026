/**
 * Unit tests for OptimizedContextAssembler.
 *
 * Tests chunks are sorted by relevance score descending.
 * Tests reduction percentage calculation with known values.
 * Tests edge case: no kept chunks.
 *
 * Requirements: 7.1, 7.2, 7.3, 7.4, 7.5
 */

import { describe, it, expect } from "vitest";
import { OptimizedContextAssembler } from "../components/optimizedContextAssembler";
import { estimate } from "../components/tokenEstimator";
import { ContextChunk, MemoryBlock } from "../models/types";

const assembler = new OptimizedContextAssembler();

function makeChunk(overrides: Partial<ContextChunk>): ContextChunk {
  return {
    id: overrides.id ?? "chunk-1",
    sourceLabel: overrides.sourceLabel ?? "open_file",
    filePath: overrides.filePath ?? "/workspace/test.ts",
    content: overrides.content ?? "some content",
    startLine: overrides.startLine ?? 1,
    endLine: overrides.endLine ?? 10,
    tokenCount: overrides.tokenCount ?? 50,
    relevanceScore: overrides.relevanceScore ?? 0.8,
    classification: overrides.classification ?? "keep",
  };
}

function makeMemoryBlock(overrides?: Partial<MemoryBlock>): MemoryBlock {
  return {
    task: overrides?.task ?? "Implement feature X",
    stack: overrides?.stack ?? "TypeScript, React",
    constraints: overrides?.constraints ?? ["Must be fast"],
    known_issues: overrides?.known_issues ?? ["TODO: fix bug"],
  };
}

describe("OptimizedContextAssembler", () => {
  describe("chunk sorting", () => {
    it("should sort kept chunks by relevance score in descending order", () => {
      const chunks = [
        makeChunk({ id: "c1", relevanceScore: 0.5, tokenCount: 10 }),
        makeChunk({ id: "c2", relevanceScore: 0.9, tokenCount: 10 }),
        makeChunk({ id: "c3", relevanceScore: 0.7, tokenCount: 10 }),
      ];
      const memoryBlock = makeMemoryBlock();

      const result = assembler.assemble(chunks, memoryBlock, 1000);

      expect(result.keptChunks[0].id).toBe("c2");
      expect(result.keptChunks[1].id).toBe("c3");
      expect(result.keptChunks[2].id).toBe("c1");
      expect(result.keptChunks[0].relevanceScore).toBe(0.9);
      expect(result.keptChunks[1].relevanceScore).toBe(0.7);
      expect(result.keptChunks[2].relevanceScore).toBe(0.5);
    });

    it("should not mutate the original input array", () => {
      const chunks = [
        makeChunk({ id: "c1", relevanceScore: 0.3, tokenCount: 10 }),
        makeChunk({ id: "c2", relevanceScore: 0.9, tokenCount: 10 }),
      ];
      const originalOrder = chunks.map((c) => c.id);
      const memoryBlock = makeMemoryBlock();

      assembler.assemble(chunks, memoryBlock, 1000);

      expect(chunks.map((c) => c.id)).toEqual(originalOrder);
    });
  });

  describe("memory block placement", () => {
    it("should place the memory block in the output", () => {
      const memoryBlock = makeMemoryBlock({
        task: "Build auth flow",
        stack: "Node.js",
      });
      const chunks = [makeChunk({ tokenCount: 20 })];

      const result = assembler.assemble(chunks, memoryBlock, 500);

      expect(result.memoryBlock).toEqual(memoryBlock);
      expect(result.memoryBlock.task).toBe("Build auth flow");
      expect(result.memoryBlock.stack).toBe("Node.js");
    });
  });

  describe("reduction percentage calculation", () => {
    it("should compute correct reduction percentage with known values", () => {
      const memoryBlock = makeMemoryBlock();
      const memoryBlockTokens = estimate(JSON.stringify(memoryBlock));

      const chunks = [
        makeChunk({ id: "c1", tokenCount: 100 }),
        makeChunk({ id: "c2", tokenCount: 50 }),
      ];
      const originalTotalTokens = 1000;

      const result = assembler.assemble(chunks, memoryBlock, originalTotalTokens);

      const expectedTotal = memoryBlockTokens + 100 + 50;
      const expectedReduction =
        ((originalTotalTokens - expectedTotal) / originalTotalTokens) * 100;

      expect(result.totalTokens).toBe(expectedTotal);
      expect(result.reductionPercentage).toBeCloseTo(expectedReduction, 10);
      expect(result.originalTotalTokens).toBe(originalTotalTokens);
    });

    it("should compute 0% reduction when optimized equals original", () => {
      const memoryBlock = makeMemoryBlock({
        task: "",
        stack: "",
        constraints: [],
        known_issues: [],
      });
      const memoryBlockTokens = estimate(JSON.stringify(memoryBlock));

      // Set chunk tokens so that total equals originalTotalTokens
      const chunkTokens = 500 - memoryBlockTokens;
      const chunks = [makeChunk({ tokenCount: chunkTokens })];

      const result = assembler.assemble(chunks, memoryBlock, 500);

      expect(result.totalTokens).toBe(500);
      expect(result.reductionPercentage).toBeCloseTo(0, 10);
    });

    it("should handle negative reduction (optimized > original) gracefully", () => {
      const memoryBlock = makeMemoryBlock();
      const chunks = [makeChunk({ tokenCount: 5000 })];

      const result = assembler.assemble(chunks, memoryBlock, 100);

      // Reduction percentage will be negative, which is valid
      expect(result.reductionPercentage).toBeLessThan(0);
      expect(result.originalTotalTokens).toBe(100);
    });
  });

  describe("total tokens calculation", () => {
    it("should compute totalTokens as memory block tokens + kept chunk tokens", () => {
      const memoryBlock = makeMemoryBlock();
      const memoryBlockTokens = estimate(JSON.stringify(memoryBlock));

      const chunks = [
        makeChunk({ id: "c1", tokenCount: 30 }),
        makeChunk({ id: "c2", tokenCount: 70 }),
        makeChunk({ id: "c3", tokenCount: 100 }),
      ];

      const result = assembler.assemble(chunks, memoryBlock, 1000);

      expect(result.totalTokens).toBe(memoryBlockTokens + 30 + 70 + 100);
    });
  });

  describe("edge case: no kept chunks", () => {
    it("should handle empty kept chunks array", () => {
      const memoryBlock = makeMemoryBlock();
      const memoryBlockTokens = estimate(JSON.stringify(memoryBlock));

      const result = assembler.assemble([], memoryBlock, 500);

      expect(result.keptChunks).toEqual([]);
      expect(result.totalTokens).toBe(memoryBlockTokens);
      expect(result.memoryBlock).toEqual(memoryBlock);
      expect(result.originalTotalTokens).toBe(500);

      const expectedReduction =
        ((500 - memoryBlockTokens) / 500) * 100;
      expect(result.reductionPercentage).toBeCloseTo(expectedReduction, 10);
    });

    it("should handle zero originalTotalTokens", () => {
      const memoryBlock = makeMemoryBlock({
        task: "",
        stack: "",
        constraints: [],
        known_issues: [],
      });

      const result = assembler.assemble([], memoryBlock, 0);

      expect(result.keptChunks).toEqual([]);
      expect(result.originalTotalTokens).toBe(0);
      expect(result.reductionPercentage).toBe(0);
    });
  });
});
