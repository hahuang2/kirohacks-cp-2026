import { describe, it, expect } from "vitest";
import { ScoringEngine } from "../components/scoringEngine";
import { ContextChunk, ContextSource, SourceLabel } from "../models/types";
import { ScoringConfig, DEFAULT_SCORING_CONFIG } from "../models/config";

/**
 * Unit tests for ScoringEngine.
 * Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5
 */

const engine = new ScoringEngine();

function makeChunk(
  id: string,
  content: string,
  filePath: string,
  sourceLabel: SourceLabel
): ContextChunk {
  return {
    id,
    sourceLabel,
    filePath,
    content,
    startLine: 1,
    endLine: 10,
    tokenCount: 0,
    relevanceScore: 0,
    classification: null,
  };
}

function makeSource(
  filePath: string,
  label: SourceLabel,
  lastEdited: number
): ContextSource {
  return {
    label,
    filePath,
    content: "",
    lastEdited,
  };
}

describe("ScoringEngine", () => {
  describe("known inputs produce expected scores (regression)", () => {
    /**
     * Validates: Requirements 4.1, 4.2, 4.3, 4.4
     * A chunk from the active file with high keyword overlap and recent edit
     * should score high.
     */
    it("should produce a high score for an active_file chunk with full keyword overlap and recent edit", () => {
      const content = "function calculate total price";
      const activeFileContent = "function calculate total price";
      const filePath = "/workspace/main.ts";

      const chunk = makeChunk("c1", content, filePath, "active_file");
      const source = makeSource(filePath, "active_file", Date.now());

      const config = DEFAULT_SCORING_CONFIG;
      const scored = engine.score([chunk], activeFileContent, config, [source]);

      // keyword overlap = 1.0 (identical), recency = 1.0 (single chunk), priority = 0.8
      // score = 0.4 * 1.0 + 0.3 * 1.0 + 0.3 * 0.8 = 0.4 + 0.3 + 0.24 = 0.94
      expect(scored[0].relevanceScore).toBeCloseTo(0.94, 2);
    });

    /**
     * Validates: Requirements 4.1, 4.4
     * A chunk from an open_file with no keyword overlap should score low.
     */
    it("should produce a low score for an open_file chunk with no keyword overlap", () => {
      const content = "completely unrelated words here";
      const activeFileContent = "function calculate total price";
      const filePath = "/workspace/other.ts";

      const chunk = makeChunk("c1", content, filePath, "open_file");
      const source = makeSource(filePath, "open_file", Date.now());

      const config = DEFAULT_SCORING_CONFIG;
      const scored = engine.score([chunk], activeFileContent, config, [source]);

      // keyword overlap ≈ 0, recency = 1.0 (single chunk), priority = 0.3
      // score ≈ 0.4 * 0 + 0.3 * 1.0 + 0.3 * 0.3 = 0 + 0.3 + 0.09 = 0.39
      expect(scored[0].relevanceScore).toBeCloseTo(0.39, 2);
    });

    /**
     * Validates: Requirements 4.4
     * A selection chunk should score higher than an active_file chunk
     * when all else is equal.
     */
    it("should score selection higher than active_file for identical content and recency", () => {
      const content = "some shared content";
      const activeFileContent = "some shared content";
      const selPath = "/workspace/sel.ts";
      const actPath = "/workspace/act.ts";

      const selChunk = makeChunk("sel", content, selPath, "selection");
      const actChunk = makeChunk("act", content, actPath, "active_file");

      const selSource = makeSource(selPath, "selection", 1_600_000_000_000);
      const actSource = makeSource(actPath, "active_file", 1_600_000_000_000);

      const config = DEFAULT_SCORING_CONFIG;
      const scored = engine.score(
        [selChunk, actChunk],
        activeFileContent,
        config,
        [selSource, actSource]
      );

      const selScored = scored.find((c) => c.sourceLabel === "selection")!;
      const actScored = scored.find((c) => c.sourceLabel === "active_file")!;

      expect(selScored.relevanceScore).toBeGreaterThan(actScored.relevanceScore);
    });
  });

  describe("edge cases", () => {
    /**
     * Validates: Requirements 4.1
     * Empty active file content should still produce valid scores.
     */
    it("should handle empty active file content", () => {
      const chunk = makeChunk("c1", "some content here", "/workspace/file.ts", "active_file");
      const source = makeSource("/workspace/file.ts", "active_file", Date.now());

      const config = DEFAULT_SCORING_CONFIG;
      const scored = engine.score([chunk], "", config, [source]);

      expect(scored).toHaveLength(1);
      expect(scored[0].relevanceScore).toBeGreaterThanOrEqual(0.0);
      expect(scored[0].relevanceScore).toBeLessThanOrEqual(1.0);
    });

    /**
     * Validates: Requirements 4.1
     * A single chunk should still be scored correctly.
     */
    it("should handle a single chunk", () => {
      const chunk = makeChunk("c1", "hello world", "/workspace/file.ts", "open_file");
      const source = makeSource("/workspace/file.ts", "open_file", Date.now());

      const config = DEFAULT_SCORING_CONFIG;
      const scored = engine.score([chunk], "hello world", config, [source]);

      expect(scored).toHaveLength(1);
      expect(scored[0].relevanceScore).toBeGreaterThanOrEqual(0.0);
      expect(scored[0].relevanceScore).toBeLessThanOrEqual(1.0);
    });

    /**
     * Validates: Requirements 4.3
     * When all chunks have the same timestamp, recency should be equal for all.
     */
    it("should assign equal recency when all timestamps are the same", () => {
      const ts = 1_600_000_000_000;
      const content = "identical content";
      const activeContent = "identical content";

      const chunk1 = makeChunk("c1", content, "/workspace/a.ts", "open_file");
      const chunk2 = makeChunk("c2", content, "/workspace/b.ts", "open_file");

      const source1 = makeSource("/workspace/a.ts", "open_file", ts);
      const source2 = makeSource("/workspace/b.ts", "open_file", ts);

      const config = DEFAULT_SCORING_CONFIG;
      const scored = engine.score(
        [chunk1, chunk2],
        activeContent,
        config,
        [source1, source2]
      );

      // Same content, same label, same timestamp → identical scores
      expect(scored[0].relevanceScore).toBe(scored[1].relevanceScore);
    });

    /**
     * Validates: Requirements 4.1
     * Empty chunks array should return empty array.
     */
    it("should return empty array for empty chunks input", () => {
      const config = DEFAULT_SCORING_CONFIG;
      const scored = engine.score([], "some content", config, []);

      expect(scored).toHaveLength(0);
    });

    /**
     * Validates: Requirements 4.5
     * Deterministic: running twice with the same inputs produces the same scores.
     */
    it("should produce identical scores on repeated runs with the same inputs", () => {
      const content = "function test example code";
      const activeContent = "function test example code";
      const filePath = "/workspace/test.ts";

      const chunk1 = makeChunk("c1", content, filePath, "active_file");
      const source1 = makeSource(filePath, "active_file", Date.now());

      const config = DEFAULT_SCORING_CONFIG;

      const scored1 = engine.score([{ ...chunk1 }], activeContent, config, [source1]);
      const scored2 = engine.score([{ ...chunk1 }], activeContent, config, [source1]);

      expect(scored1[0].relevanceScore).toBe(scored2[0].relevanceScore);
    });
  });
});
