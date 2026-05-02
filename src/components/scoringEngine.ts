/**
 * ScoringEngine — assigns relevance scores to context chunks.
 *
 * Computes a weighted combination of three factors:
 *  1. **Keyword overlap** (default weight 0.4): Jaccard similarity between
 *     chunk tokens and active file tokens.
 *  2. **Recency** (default weight 0.3): Normalized `lastEdited` timestamps
 *     across all sources, scaled to [0, 1].
 *  3. **Source priority** (default weight 0.3): Fixed weights per source label —
 *     selection: 1.0, active_file: 0.8, open_file: 0.3.
 *
 * Final score = weighted sum, clamped to [0.0, 1.0].
 * Deterministic: identical inputs always produce identical scores.
 *
 * Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 15.3
 */

import { ContextChunk, ContextSource, SourceLabel } from "../models/types";
import { ScoringConfig } from "../models/config";

/** Fixed priority weights for each source label. */
const SOURCE_PRIORITY: Record<SourceLabel, number> = {
  selection: 1.0,
  active_file: 0.8,
  open_file: 0.3,
};

/**
 * Tokenize text into a set of unique lowercase tokens.
 *
 * Splits on whitespace and converts to lowercase for case-insensitive matching.
 */
function tokenize(text: string): Set<string> {
  if (!text || text.trim().length === 0) {
    return new Set();
  }
  const tokens = text
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 0);
  return new Set(tokens);
}

/**
 * Compute Jaccard similarity between two token sets.
 *
 * Jaccard = |intersection| / |union|
 * Returns 0 if both sets are empty.
 */
function jaccardSimilarity(setA: Set<string>, setB: Set<string>): number {
  if (setA.size === 0 && setB.size === 0) {
    return 0;
  }

  let intersectionSize = 0;
  // Iterate over the smaller set for efficiency
  const [smaller, larger] = setA.size <= setB.size ? [setA, setB] : [setB, setA];
  for (const token of smaller) {
    if (larger.has(token)) {
      intersectionSize++;
    }
  }

  const unionSize = setA.size + setB.size - intersectionSize;
  if (unionSize === 0) {
    return 0;
  }

  return intersectionSize / unionSize;
}

/**
 * Build a map from filePath to lastEdited timestamp from the sources array.
 */
function buildLastEditedMap(sources: ContextSource[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const source of sources) {
    // If multiple sources share the same filePath, use the most recent timestamp
    const existing = map.get(source.filePath);
    if (existing === undefined || source.lastEdited > existing) {
      map.set(source.filePath, source.lastEdited);
    }
  }
  return map;
}

/**
 * Normalize recency values to [0, 1] across all chunks.
 *
 * The most recently edited source gets 1.0, the oldest gets 0.0.
 * If all timestamps are identical, all chunks get 1.0.
 */
function computeRecencyScores(
  chunks: ContextChunk[],
  lastEditedMap: Map<string, number>
): Map<string, number> {
  const recencyMap = new Map<string, number>();

  if (chunks.length === 0) {
    return recencyMap;
  }

  // Collect all timestamps for chunks
  const timestamps: number[] = [];
  for (const chunk of chunks) {
    const ts = lastEditedMap.get(chunk.filePath) ?? 0;
    timestamps.push(ts);
  }

  const minTs = Math.min(...timestamps);
  const maxTs = Math.max(...timestamps);
  const range = maxTs - minTs;

  for (const chunk of chunks) {
    const ts = lastEditedMap.get(chunk.filePath) ?? 0;
    const recency = range === 0 ? 1.0 : (ts - minTs) / range;
    recencyMap.set(chunk.id, recency);
  }

  return recencyMap;
}

/**
 * Clamp a value to the range [0.0, 1.0].
 */
function clamp01(value: number): number {
  return Math.max(0.0, Math.min(1.0, value));
}

/**
 * Score context chunks for relevance using keyword overlap, recency,
 * and source priority.
 *
 * @param chunks - The context chunks to score.
 * @param activeFileContent - The content of the active file for keyword comparison.
 * @param config - Scoring weights configuration.
 * @param sources - The original context sources (used to look up lastEdited timestamps).
 * @returns The same chunks array with `relevanceScore` populated.
 */
export function score(
  chunks: ContextChunk[],
  activeFileContent: string,
  config: ScoringConfig,
  sources: ContextSource[]
): ContextChunk[] {
  if (chunks.length === 0) {
    return chunks;
  }

  // Tokenize the active file content once
  const activeTokens = tokenize(activeFileContent);

  // Build lastEdited lookup from sources
  const lastEditedMap = buildLastEditedMap(sources);

  // Compute recency scores for all chunks
  const recencyScores = computeRecencyScores(chunks, lastEditedMap);

  // Score each chunk
  for (const chunk of chunks) {
    // 1. Keyword overlap via Jaccard similarity
    const chunkTokens = tokenize(chunk.content);
    const keywordScore = jaccardSimilarity(chunkTokens, activeTokens);

    // 2. Recency (normalized across all chunks)
    const recencyScore = recencyScores.get(chunk.id) ?? 0;

    // 3. Source priority
    const priorityScore = SOURCE_PRIORITY[chunk.sourceLabel] ?? 0;

    // Weighted sum, clamped to [0.0, 1.0]
    const rawScore =
      config.keywordWeight * keywordScore +
      config.recencyWeight * recencyScore +
      config.priorityWeight * priorityScore;

    chunk.relevanceScore = clamp01(rawScore);
  }

  return chunks;
}

/**
 * ScoringEngine class providing the interface defined in the design document.
 */
export class ScoringEngine {
  /**
   * Score context chunks for relevance.
   *
   * @param chunks - The context chunks to score.
   * @param activeFileContent - The content of the active file for keyword comparison.
   * @param config - Scoring weights configuration.
   * @param sources - The original context sources (for lastEdited timestamps).
   * @returns The chunks with `relevanceScore` populated.
   */
  score(
    chunks: ContextChunk[],
    activeFileContent: string,
    config: ScoringConfig,
    sources: ContextSource[]
  ): ContextChunk[] {
    return score(chunks, activeFileContent, config, sources);
  }
}
