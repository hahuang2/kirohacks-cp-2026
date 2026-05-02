// Feature: context-lens, Property 4: Scores bounded in valid range

import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { ScoringEngine } from "../components/scoringEngine";
import { ContextChunk, ContextSource, SourceLabel } from "../models/types";
import { ScoringConfig } from "../models/config";

/**
 * Property-based tests for ScoringEngine (Properties 4–8).
 *
 * **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5**
 */

const engine = new ScoringEngine();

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
  .lorem({ maxCount: 30, mode: "sentences" })
  .filter((s) => s.trim().length > 0);

const timestampArb = fc.integer({ min: 1_000_000_000_000, max: 1_700_000_000_000 });

/** Generate a valid ScoringConfig whose weights are positive and sum to ~1. */
const scoringConfigArb: fc.Arbitrary<ScoringConfig> = fc
  .tuple(
    fc.integer({ min: 1, max: 100 }),
    fc.integer({ min: 1, max: 100 }),
    fc.integer({ min: 1, max: 100 })
  )
  .map(([a, b, c]) => {
    const total = a + b + c;
    return {
      keywordWeight: a / total,
      recencyWeight: b / total,
      priorityWeight: c / total,
    };
  });

let chunkCounter = 0;

function makeChunk(overrides: Partial<ContextChunk> & { content: string; filePath: string; sourceLabel: SourceLabel }): ContextChunk {
  chunkCounter++;
  return {
    id: overrides.id ?? `chunk-${chunkCounter}`,
    sourceLabel: overrides.sourceLabel,
    filePath: overrides.filePath,
    content: overrides.content,
    startLine: overrides.startLine ?? 1,
    endLine: overrides.endLine ?? 10,
    tokenCount: overrides.tokenCount ?? 0,
    relevanceScore: overrides.relevanceScore ?? 0,
    classification: overrides.classification ?? null,
  };
}

function makeSource(filePath: string, label: SourceLabel, lastEdited: number): ContextSource {
  return {
    label,
    filePath,
    content: "",
    lastEdited,
  };
}

// ── Chunk + matching source arbitrary ───────────────────────────────

const chunkWithSourceArb = fc
  .tuple(sourceLabelArb, filePathArb, contentArb, timestampArb)
  .map(([label, filePath, content, lastEdited]) => {
    const chunk = makeChunk({
      id: `${filePath}:1-10`,
      sourceLabel: label,
      filePath,
      content,
    });
    const source = makeSource(filePath, label, lastEdited);
    return { chunk, source };
  });

const chunksWithSourcesArb = fc
  .array(chunkWithSourceArb, { minLength: 1, maxLength: 10 })
  .map((pairs) => ({
    chunks: pairs.map((p) => p.chunk),
    sources: pairs.map((p) => p.source),
  }));

// ── Property 4: Scores bounded in valid range ───────────────────────

describe("ScoringEngine Property Tests", () => {
  // Feature: context-lens, Property 4: Scores bounded in valid range
  /**
   * Property 4: Scores bounded in valid range
   *
   * For any set of ContextChunk objects and any valid ScoringConfig,
   * the ScoringEngine SHALL assign a relevanceScore between 0.0 and 1.0
   * (inclusive) to every chunk.
   *
   * **Validates: Requirements 4.1**
   */
  it("Property 4: Scores bounded in valid range", () => {
    fc.assert(
      fc.property(
        chunksWithSourcesArb,
        contentArb,
        scoringConfigArb,
        ({ chunks, sources }, activeFileContent, config) => {
          const scored = engine.score(
            chunks.map((c) => ({ ...c })),
            activeFileContent,
            config,
            sources
          );

          for (const chunk of scored) {
            expect(chunk.relevanceScore).toBeGreaterThanOrEqual(0.0);
            expect(chunk.relevanceScore).toBeLessThanOrEqual(1.0);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  // Feature: context-lens, Property 5: Keyword overlap increases score
  /**
   * Property 5: Keyword overlap increases score
   *
   * For any two ContextChunk objects that are identical except for their content,
   * where one chunk has strictly greater keyword overlap with the active file
   * content than the other, and both have the same recency and source priority,
   * the chunk with greater keyword overlap SHALL receive a higher or equal
   * relevanceScore.
   *
   * **Validates: Requirements 4.2**
   */
  it("Property 5: Keyword overlap increases score", () => {
    /**
     * Strategy: generate an active file with some keywords. Create two chunks
     * sharing the same filePath, sourceLabel, and timestamp. One chunk contains
     * a subset of the active file keywords (low overlap), the other contains
     * a superset (high overlap). The high-overlap chunk should score >= the
     * low-overlap chunk.
     */
    const keywordOverlapArb = fc
      .tuple(
        // base words that appear in the active file
        fc.array(
          fc.stringOf(fc.constantFrom(..."abcdefghijklmnopqrstuvwxyz".split("")), {
            minLength: 3,
            maxLength: 8,
          }),
          { minLength: 3, maxLength: 10 }
        ),
        sourceLabelArb,
        filePathArb,
        timestampArb,
        scoringConfigArb
      )
      .filter(([words]) => new Set(words).size >= 3)
      .map(([words, label, filePath, ts, config]) => {
        const uniqueWords = [...new Set(words)];
        const activeContent = uniqueWords.join(" ");

        // Low overlap: use only the first word + some filler
        const lowContent = uniqueWords[0] + " xyzfiller nomatching";
        // High overlap: use all unique words
        const highContent = uniqueWords.join(" ");

        const lowChunk = makeChunk({
          id: `${filePath}:1-5`,
          sourceLabel: label,
          filePath,
          content: lowContent,
        });
        const highChunk = makeChunk({
          id: `${filePath}:6-10`,
          sourceLabel: label,
          filePath,
          content: highContent,
        });

        const source = makeSource(filePath, label, ts);

        return { lowChunk, highChunk, activeContent, source, config };
      });

    fc.assert(
      fc.property(keywordOverlapArb, ({ lowChunk, highChunk, activeContent, source, config }) => {
        const scoredLow = engine.score([{ ...lowChunk }], activeContent, config, [source]);
        const scoredHigh = engine.score([{ ...highChunk }], activeContent, config, [source]);

        // Higher keyword overlap should produce higher or equal score
        expect(scoredHigh[0].relevanceScore).toBeGreaterThanOrEqual(
          scoredLow[0].relevanceScore
        );
      }),
      { numRuns: 100 }
    );
  });

  // Feature: context-lens, Property 6: Recency increases score
  /**
   * Property 6: Recency increases score
   *
   * For any two ContextChunk objects that are identical except for their
   * lastEdited timestamp, where one chunk has a more recent timestamp than
   * the other, and both have the same content and source label, the more
   * recently edited chunk SHALL receive a higher or equal relevanceScore.
   *
   * **Validates: Requirements 4.3**
   */
  it("Property 6: Recency increases score", () => {
    const recencyArb = fc
      .tuple(
        contentArb,
        sourceLabelArb,
        // Two distinct timestamps — older and newer
        fc.integer({ min: 1_000_000_000_000, max: 1_600_000_000_000 }),
        fc.integer({ min: 1_600_000_000_001, max: 1_700_000_000_000 }),
        scoringConfigArb
      )
      .map(([content, label, olderTs, newerTs, config]) => {
        const olderPath = "/workspace/older.ts";
        const newerPath = "/workspace/newer.ts";

        const olderChunk = makeChunk({
          id: `${olderPath}:1-10`,
          sourceLabel: label,
          filePath: olderPath,
          content,
        });
        const newerChunk = makeChunk({
          id: `${newerPath}:1-10`,
          sourceLabel: label,
          filePath: newerPath,
          content,
        });

        const olderSource = makeSource(olderPath, label, olderTs);
        const newerSource = makeSource(newerPath, label, newerTs);

        return { olderChunk, newerChunk, olderSource, newerSource, content, config };
      });

    fc.assert(
      fc.property(recencyArb, ({ olderChunk, newerChunk, olderSource, newerSource, content, config }) => {
        // Score both chunks together so recency normalization sees both timestamps
        const chunks = [
          { ...olderChunk },
          { ...newerChunk },
        ];
        const sources = [olderSource, newerSource];

        const scored = engine.score(chunks, content, config, sources);

        const olderScored = scored.find((c) => c.filePath === olderSource.filePath)!;
        const newerScored = scored.find((c) => c.filePath === newerSource.filePath)!;

        // More recent should score higher or equal
        expect(newerScored.relevanceScore).toBeGreaterThanOrEqual(
          olderScored.relevanceScore
        );
      }),
      { numRuns: 100 }
    );
  });

  // Feature: context-lens, Property 7: Source priority ordering
  /**
   * Property 7: Source priority ordering
   *
   * For any three ContextChunk objects that are identical except for their
   * sourceLabel, where one has label "selection", one has label "active_file",
   * and one has label "open_file", and all have the same content and recency,
   * the "selection" chunk SHALL have the highest relevanceScore, the
   * "active_file" chunk SHALL have the next highest, and the "open_file"
   * chunk SHALL have the lowest.
   *
   * **Validates: Requirements 4.4**
   */
  it("Property 7: Source priority ordering", () => {
    const priorityArb = fc
      .tuple(contentArb, timestampArb, scoringConfigArb)
      .map(([content, ts, config]) => {
        const selPath = "/workspace/sel.ts";
        const actPath = "/workspace/act.ts";
        const openPath = "/workspace/opn.ts";

        const selChunk = makeChunk({
          id: `${selPath}:1-10`,
          sourceLabel: "selection",
          filePath: selPath,
          content,
        });
        const actChunk = makeChunk({
          id: `${actPath}:1-10`,
          sourceLabel: "active_file",
          filePath: actPath,
          content,
        });
        const openChunk = makeChunk({
          id: `${openPath}:1-10`,
          sourceLabel: "open_file",
          filePath: openPath,
          content,
        });

        const selSource = makeSource(selPath, "selection", ts);
        const actSource = makeSource(actPath, "active_file", ts);
        const openSource = makeSource(openPath, "open_file", ts);

        return { selChunk, actChunk, openChunk, selSource, actSource, openSource, content, config };
      });

    fc.assert(
      fc.property(
        priorityArb,
        ({ selChunk, actChunk, openChunk, selSource, actSource, openSource, content, config }) => {
          const chunks = [
            { ...selChunk },
            { ...actChunk },
            { ...openChunk },
          ];
          const sources = [selSource, actSource, openSource];

          const scored = engine.score(chunks, content, config, sources);

          const selScored = scored.find((c) => c.sourceLabel === "selection")!;
          const actScored = scored.find((c) => c.sourceLabel === "active_file")!;
          const openScored = scored.find((c) => c.sourceLabel === "open_file")!;

          expect(selScored.relevanceScore).toBeGreaterThanOrEqual(actScored.relevanceScore);
          expect(actScored.relevanceScore).toBeGreaterThanOrEqual(openScored.relevanceScore);
        }
      ),
      { numRuns: 100 }
    );
  });

  // Feature: context-lens, Property 8: Scoring determinism
  /**
   * Property 8: Scoring determinism
   *
   * For any set of ContextChunk objects, active file content, and ScoringConfig,
   * running the ScoringEngine twice with identical inputs SHALL produce identical
   * relevanceScore values for every chunk.
   *
   * **Validates: Requirements 4.5**
   */
  it("Property 8: Scoring determinism", () => {
    fc.assert(
      fc.property(
        chunksWithSourcesArb,
        contentArb,
        scoringConfigArb,
        ({ chunks, sources }, activeFileContent, config) => {
          // First run — use fresh copies
          const chunksRun1 = chunks.map((c) => ({ ...c, relevanceScore: 0 }));
          const scored1 = engine.score(chunksRun1, activeFileContent, config, sources);

          // Second run — use fresh copies again (score mutates in place)
          const chunksRun2 = chunks.map((c) => ({ ...c, relevanceScore: 0 }));
          const scored2 = engine.score(chunksRun2, activeFileContent, config, sources);

          expect(scored1.length).toBe(scored2.length);
          for (let i = 0; i < scored1.length; i++) {
            expect(scored1[i].relevanceScore).toBe(scored2[i].relevanceScore);
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});
