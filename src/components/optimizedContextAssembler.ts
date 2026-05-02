/**
 * OptimizedContextAssembler — combines kept chunks, compressed snippets,
 * and the memory block into the final optimized context output.
 *
 * Requirements: 7.1, 7.2, 7.3, 7.4, 7.5
 */

import { ContextChunk, MemoryBlock, OptimizedContext, CompressedSnippet } from "../models/types";
import { estimate } from "./tokenEstimator";

/** Max high-signal lines to keep per compressed chunk. */
const MAX_SNIPPET_LINES = 12;

/** Max tokens per snippet. */
const MAX_SNIPPET_TOKENS = 120;

/**
 * Patterns that indicate a high-signal line worth keeping in a snippet.
 */
const HIGH_SIGNAL_PATTERNS = [
  // Function/method signatures
  /^\s*(export\s+)?(async\s+)?function\s+\w+/,
  /^\s*(public|private|protected)\s+(async\s+)?\w+\s*\(/,
  /^\s*async\s+\w+\s*\(/,
  /^\s*(export\s+)?class\s+\w+/,
  /^\s*(export\s+)?interface\s+\w+/,
  /^\s*def\s+\w+/,                          // Python functions
  /^\s*@app\.\w+/,                           // Flask/Express decorators

  // Important constants and config
  /^\s*(export\s+)?(const|let|var)\s+[A-Z_]{2,}\s*=/,  // UPPER_CASE constants
  /^\s*[A-Z_]{2,}\s*=\s*/,                              // Python constants

  // Constraints and requirements (comments)
  /\/\/.*\b(must|should not|cannot|require|limit)\b/i,
  /#.*\b(must|should not|cannot|require|limit)\b/i,

  // TODOs, FIXMEs, HACKs
  /\b(TODO|FIXME|HACK|BUG)\b/,

  // Key control flow
  /^\s*throw\s+new\s+Error/,
  /^\s*if\s*\(.*\.length\s*[<>=]/,          // validation checks

  // SQL table definitions
  /^\s*CREATE\s+TABLE/i,

  // Import statements (show dependencies)
  /^\s*import\s+.*\s+from\s+/,
  /^\s*from\s+\w+\s+import\s+/,             // Python imports
];

/**
 * Extract high-signal lines from a chunk's content.
 * Returns the most important lines, capped at MAX_SNIPPET_LINES
 * and MAX_SNIPPET_TOKENS.
 */
export function extractHighSignalLines(content: string): string[] {
  const lines = content.split(/\r?\n/);
  const signalLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;

    const isHighSignal = HIGH_SIGNAL_PATTERNS.some((p) => p.test(trimmed));
    if (isHighSignal) {
      signalLines.push(trimmed);
    }

    if (signalLines.length >= MAX_SNIPPET_LINES) break;
  }

  // Trim to token budget
  const result: string[] = [];
  let tokensSoFar = 0;
  for (const line of signalLines) {
    const lineTokens = estimate(line);
    if (tokensSoFar + lineTokens > MAX_SNIPPET_TOKENS && result.length > 0) {
      break;
    }
    result.push(line);
    tokensSoFar += lineTokens;
  }

  return result;
}

/**
 * Build compressed snippets from chunks classified as "compress".
 */
function buildCompressedSnippets(compressedChunks: ContextChunk[]): CompressedSnippet[] {
  const snippets: CompressedSnippet[] = [];

  for (const chunk of compressedChunks) {
    const lines = extractHighSignalLines(chunk.content);
    if (lines.length === 0) continue;

    const snippetText = lines.join("\n");
    snippets.push({
      filePath: chunk.filePath,
      lines,
      tokenCount: estimate(snippetText),
    });
  }

  return snippets;
}

/**
 * Assemble the optimized context from kept chunks, compressed chunks,
 * and a memory block.
 */
export function assemble(
  keptChunks: ContextChunk[],
  memoryBlock: MemoryBlock,
  originalTotalTokens: number,
  compressedChunks?: ContextChunk[]
): OptimizedContext {
  // Sort kept chunks by relevanceScore descending
  const sortedChunks = [...keptChunks].sort(
    (a, b) => b.relevanceScore - a.relevanceScore
  );

  // Build compressed snippets
  const compressedSnippets = buildCompressedSnippets(compressedChunks ?? []);

  // Compute token counts
  const memoryBlockTokens = estimate(JSON.stringify(memoryBlock));
  const keptChunkTokens = sortedChunks.reduce((sum, c) => sum + c.tokenCount, 0);
  const snippetTokens = compressedSnippets.reduce((sum, s) => sum + s.tokenCount, 0);
  const totalTokens = memoryBlockTokens + keptChunkTokens + snippetTokens;

  const reductionPercentage =
    originalTotalTokens > 0
      ? ((originalTotalTokens - totalTokens) / originalTotalTokens) * 100
      : 0;

  return {
    memoryBlock,
    keptChunks: sortedChunks,
    compressedSnippets,
    totalTokens,
    originalTotalTokens,
    reductionPercentage,
  };
}

/**
 * OptimizedContextAssembler class.
 */
export class OptimizedContextAssembler {
  assemble(
    keptChunks: ContextChunk[],
    memoryBlock: MemoryBlock,
    originalTotalTokens: number,
    compressedChunks?: ContextChunk[]
  ): OptimizedContext {
    return assemble(keptChunks, memoryBlock, originalTotalTokens, compressedChunks);
  }
}
