// Feature: context-lens, Property 1: Chunking produces valid chunks

import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { ChunkingEngine, estimateTokens } from "../components/chunkingEngine";
import { ContextSource, SourceLabel } from "../models/types";
import { ChunkingConfig } from "../models/config";

/**
 * Property-based test: Chunking produces valid chunks (Property 1)
 *
 * For any valid ContextSource and any valid ChunkingConfig, the ChunkingEngine
 * SHALL produce at least one ContextChunk per source, every chunk SHALL have a
 * tokenCount (estimated) not exceeding maxChunkTokens, and every chunk SHALL
 * retain the sourceLabel and filePath of its originating ContextSource.
 *
 * **Validates: Requirements 2.1, 2.2, 2.4**
 */

/** Arbitrary for source labels. */
const sourceLabelArb: fc.Arbitrary<SourceLabel> = fc.constantFrom(
  "selection",
  "active_file",
  "open_file"
);

/** Arbitrary for code file extensions. */
const codeExtensionArb = fc.constantFrom(".ts", ".js", ".py");

/** Arbitrary for text file extensions. */
const textExtensionArb = fc.constantFrom(".md", ".txt");

/** Arbitrary for file extensions (mix of code and text). */
const fileExtensionArb = fc.oneof(codeExtensionArb, textExtensionArb);

/** Arbitrary for file paths with a random extension. */
const filePathArb = fc
  .tuple(
    fc.stringOf(fc.constantFrom(...("abcdefghijklmnopqrstuvwxyz".split(""))), {
      minLength: 1,
      maxLength: 10,
    }),
    fileExtensionArb
  )
  .map(([name, ext]) => `/workspace/${name}${ext}`);

/**
 * Arbitrary for non-empty content strings.
 * Uses fc.lorem() to generate realistic multi-word content.
 */
const contentArb = fc.lorem({ maxCount: 50, mode: "sentences" }).filter(
  (s) => s.trim().length > 0
);

/** Arbitrary for a ContextSource with random content, path, and label. */
const contextSourceArb: fc.Arbitrary<ContextSource> = fc
  .tuple(sourceLabelArb, filePathArb, contentArb, fc.nat({ max: 1_700_000_000_000 }))
  .map(([label, filePath, content, lastEdited]) => ({
    label,
    filePath,
    content,
    lastEdited,
  }));

/** Arbitrary for a non-empty array of ContextSources. */
const contextSourcesArb = fc.array(contextSourceArb, { minLength: 1, maxLength: 5 });

/** Arbitrary for ChunkingConfig with maxChunkTokens between 10 and 1000. */
const chunkingConfigArb: fc.Arbitrary<ChunkingConfig> = fc
  .integer({ min: 10, max: 1000 })
  .map((maxChunkTokens) => ({ maxChunkTokens }));

describe("ChunkingEngine Property Tests", () => {
  const engine = new ChunkingEngine();

  it("Property 1: Chunking produces valid chunks", () => {
    fc.assert(
      fc.property(
        contextSourcesArb,
        chunkingConfigArb,
        (sources, config) => {
          const chunks = engine.chunk(sources, config);

          // 1. At least one chunk per source
          for (const source of sources) {
            const sourceChunks = chunks.filter(
              (c) => c.filePath === source.filePath
            );
            expect(sourceChunks.length).toBeGreaterThanOrEqual(1);
          }

          // 2. Every chunk's estimated token count does not exceed maxChunkTokens
          for (const chunk of chunks) {
            const tokens = estimateTokens(chunk.content);
            expect(tokens).toBeLessThanOrEqual(config.maxChunkTokens);
          }

          // 3. Every chunk preserves sourceLabel and filePath of its originating source
          for (const chunk of chunks) {
            const originSource = sources.find(
              (s) => s.filePath === chunk.filePath
            );
            expect(originSource).toBeDefined();
            expect(chunk.sourceLabel).toBe(originSource!.label);
            expect(chunk.filePath).toBe(originSource!.filePath);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  // Feature: context-lens, Property 2: Small sources produce exactly one chunk
  /**
   * Property-based test: Small sources produce exactly one chunk (Property 2)
   *
   * For any ContextSource whose content has fewer tokens than maxChunkTokens,
   * the ChunkingEngine SHALL produce exactly one ContextChunk for that source.
   *
   * **Validates: Requirements 2.5**
   */
  it("Property 2: Small sources produce exactly one chunk", () => {
    /**
     * Strategy: generate a maxChunkTokens value (50–500), then generate content
     * that is guaranteed to be small enough by using fc.lorem with a small maxCount
     * and filtering to ensure estimateTokens(content) < maxChunkTokens.
     */
    const smallSourceArb = fc
      .integer({ min: 50, max: 500 })
      .chain((maxChunkTokens) =>
        fc
          .tuple(
            sourceLabelArb,
            filePathArb,
            fc
              .lorem({ maxCount: 10, mode: "sentences" })
              .filter(
                (s) =>
                  s.trim().length > 0 &&
                  estimateTokens(s) < maxChunkTokens
              ),
            fc.nat({ max: 1_700_000_000_000 })
          )
          .map(
            ([label, filePath, content, lastEdited]) =>
              ({
                source: { label, filePath, content, lastEdited } as ContextSource,
                maxChunkTokens,
              })
          )
      );

    fc.assert(
      fc.property(smallSourceArb, ({ source, maxChunkTokens }) => {
        const config: ChunkingConfig = { maxChunkTokens };
        const chunks = engine.chunk([source], config);

        // Exactly one chunk should be produced for a small source
        expect(chunks).toHaveLength(1);

        // The single chunk should preserve source metadata
        expect(chunks[0].sourceLabel).toBe(source.label);
        expect(chunks[0].filePath).toBe(source.filePath);
      }),
      { numRuns: 100 }
    );
  });
});
