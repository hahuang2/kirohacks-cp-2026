import { describe, it, expect } from "vitest";
import { ChunkingEngine, estimateTokens } from "../components/chunkingEngine";
import { ContextSource } from "../models/types";
import { ChunkingConfig } from "../models/config";

/**
 * Unit tests for ChunkingEngine.
 * Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5
 */

function makeSource(
  content: string,
  filePath = "/workspace/file.ts",
  label: "selection" | "active_file" | "open_file" = "active_file"
): ContextSource {
  return {
    label,
    filePath,
    content,
    lastEdited: Date.now(),
  };
}

describe("ChunkingEngine", () => {
  const engine = new ChunkingEngine();

  describe("small sources produce exactly one chunk", () => {
    /**
     * Validates: Requirement 2.5
     * A source smaller than maxChunkTokens produces exactly one chunk.
     */
    it("should produce exactly one chunk for a small source", () => {
      const source = makeSource("const x = 1;\nconst y = 2;");
      const config: ChunkingConfig = { maxChunkTokens: 500 };

      const chunks = engine.chunk([source], config);

      expect(chunks).toHaveLength(1);
      expect(chunks[0].content).toBe("const x = 1;\nconst y = 2;");
      expect(chunks[0].startLine).toBe(1);
      expect(chunks[0].endLine).toBe(2);
    });
  });

  describe("chunk metadata preservation", () => {
    /**
     * Validates: Requirement 2.4
     * Each chunk retains sourceLabel and filePath from its originating source.
     */
    it("should preserve sourceLabel and filePath on each chunk", () => {
      const source = makeSource(
        "hello world",
        "/workspace/readme.md",
        "open_file"
      );
      const config: ChunkingConfig = { maxChunkTokens: 500 };

      const chunks = engine.chunk([source], config);

      for (const chunk of chunks) {
        expect(chunk.sourceLabel).toBe("open_file");
        expect(chunk.filePath).toBe("/workspace/readme.md");
      }
    });

    /**
     * Validates: Requirement 2.4
     * Chunk IDs follow the format {filePath}:{startLine}-{endLine}.
     */
    it("should assign unique IDs in the format filePath:startLine-endLine", () => {
      const source = makeSource("line one\nline two\nline three");
      const config: ChunkingConfig = { maxChunkTokens: 500 };

      const chunks = engine.chunk([source], config);

      expect(chunks[0].id).toBe("/workspace/file.ts:1-3");
    });

    /**
     * Validates: Requirement 2.1
     * Chunks are initialized with tokenCount: 0, relevanceScore: 0, classification: null.
     */
    it("should initialize chunks with zero tokenCount, zero relevanceScore, and null classification", () => {
      const source = makeSource("const x = 1;");
      const config: ChunkingConfig = { maxChunkTokens: 500 };

      const chunks = engine.chunk([source], config);

      for (const chunk of chunks) {
        expect(chunk.tokenCount).toBe(0);
        expect(chunk.relevanceScore).toBe(0);
        expect(chunk.classification).toBeNull();
      }
    });
  });

  describe("code file splitting at function boundaries", () => {
    /**
     * Validates: Requirement 2.3
     * Code files split at function definition boundaries.
     */
    it("should split code at function definition boundaries", () => {
      const code = [
        "function foo() {",
        "  return 1;",
        "}",
        "",
        "function bar() {",
        "  return 2;",
        "}",
      ].join("\n");

      const source = makeSource(code, "/workspace/utils.ts");
      // Use a small maxChunkTokens to force splitting
      const config: ChunkingConfig = { maxChunkTokens: 8 };

      const chunks = engine.chunk([source], config);

      expect(chunks.length).toBeGreaterThanOrEqual(2);
      // First chunk should contain foo
      expect(chunks[0].content).toContain("function foo");
      // Last chunk should contain bar
      expect(chunks[chunks.length - 1].content).toContain("function bar");
    });

    /**
     * Validates: Requirement 2.3
     * Code files split at class definition boundaries.
     */
    it("should split code at class definition boundaries", () => {
      const code = [
        "class Foo {",
        "  constructor() {}",
        "}",
        "",
        "class Bar {",
        "  constructor() {}",
        "}",
      ].join("\n");

      const source = makeSource(code, "/workspace/models.ts");
      const config: ChunkingConfig = { maxChunkTokens: 8 };

      const chunks = engine.chunk([source], config);

      expect(chunks.length).toBeGreaterThanOrEqual(2);
      expect(chunks[0].content).toContain("class Foo");
      expect(chunks[chunks.length - 1].content).toContain("class Bar");
    });
  });

  describe("text file splitting at paragraph breaks", () => {
    /**
     * Validates: Requirement 2.3
     * Text files split at paragraph breaks (double newlines).
     */
    it("should split text at paragraph breaks (double newlines)", () => {
      const text = [
        "This is the first paragraph with some words.",
        "",
        "",
        "This is the second paragraph with more words.",
      ].join("\n");

      const source = makeSource(text, "/workspace/readme.md");
      const config: ChunkingConfig = { maxChunkTokens: 15 };

      const chunks = engine.chunk([source], config);

      expect(chunks.length).toBeGreaterThanOrEqual(2);
      expect(chunks[0].content).toContain("first paragraph");
      expect(chunks[chunks.length - 1].content).toContain("second paragraph");
    });
  });

  describe("fallback to line-boundary splitting", () => {
    /**
     * Validates: Requirement 2.2
     * Falls back to line-boundary splitting if a segment exceeds maxChunkTokens.
     */
    it("should split at line boundaries when a segment exceeds maxChunkTokens", () => {
      // Create a source with many lines that form one logical block
      const lines = Array.from(
        { length: 50 },
        (_, i) => `const var${i} = ${i};`
      );
      const source = makeSource(lines.join("\n"), "/workspace/big.ts");
      const config: ChunkingConfig = { maxChunkTokens: 20 };

      const chunks = engine.chunk([source], config);

      // Should produce multiple chunks
      expect(chunks.length).toBeGreaterThan(1);

      // Each chunk should not exceed maxChunkTokens
      for (const chunk of chunks) {
        const tokens = estimateTokens(chunk.content);
        expect(tokens).toBeLessThanOrEqual(config.maxChunkTokens);
      }
    });
  });

  describe("multiple sources", () => {
    /**
     * Validates: Requirement 2.1
     * At least one chunk per source.
     */
    it("should produce at least one chunk per source", () => {
      const source1 = makeSource("const a = 1;", "/workspace/a.ts");
      const source2 = makeSource("const b = 2;", "/workspace/b.ts");
      const config: ChunkingConfig = { maxChunkTokens: 500 };

      const chunks = engine.chunk([source1, source2], config);

      const chunksForA = chunks.filter((c) => c.filePath === "/workspace/a.ts");
      const chunksForB = chunks.filter((c) => c.filePath === "/workspace/b.ts");

      expect(chunksForA.length).toBeGreaterThanOrEqual(1);
      expect(chunksForB.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe("startLine and endLine correctness", () => {
    /**
     * Validates: Requirement 2.4
     * startLine and endLine are 1-indexed and correct.
     */
    it("should have correct 1-indexed startLine and endLine for a single chunk", () => {
      const source = makeSource("line1\nline2\nline3");
      const config: ChunkingConfig = { maxChunkTokens: 500 };

      const chunks = engine.chunk([source], config);

      expect(chunks).toHaveLength(1);
      expect(chunks[0].startLine).toBe(1);
      expect(chunks[0].endLine).toBe(3);
    });
  });

  describe("estimateTokens helper", () => {
    it("should return 0 for empty string", () => {
      expect(estimateTokens("")).toBe(0);
    });

    it("should return 0 for whitespace-only string", () => {
      expect(estimateTokens("   \n\t  ")).toBe(0);
    });

    it("should return a positive count for non-empty text", () => {
      expect(estimateTokens("hello world")).toBeGreaterThan(0);
    });

    it("should apply the 1.3x multiplier", () => {
      // "hello world" has 2 words, 2 * 1.3 = 2.6, ceil = 3
      expect(estimateTokens("hello world")).toBe(3);
    });
  });

  describe("empty source handling", () => {
    it("should return no chunks for an empty sources array", () => {
      const config: ChunkingConfig = { maxChunkTokens: 500 };
      const chunks = engine.chunk([], config);
      expect(chunks).toHaveLength(0);
    });
  });
});
