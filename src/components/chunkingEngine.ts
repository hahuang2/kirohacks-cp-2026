/**
 * ChunkingEngine — splits ContextSources into ContextChunks at logical boundaries.
 *
 * Code files are split at function/class definition boundaries and blank line separators.
 * Text files are split at paragraph breaks (double newlines).
 * Falls back to line-boundary splitting if a logical segment exceeds maxChunkTokens.
 * Produces exactly one chunk if the source is smaller than maxChunkTokens.
 *
 * Requirements: 2.1, 2.2, 2.3, 2.4, 2.5
 */

import { ContextSource, ContextChunk } from "../models/types";
import { ChunkingConfig } from "../models/config";

/** Common code file extensions used to detect code vs text files. */
const CODE_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".py",
  ".java",
  ".c",
  ".cpp",
  ".cc",
  ".cxx",
  ".h",
  ".hpp",
  ".go",
  ".rs",
  ".rb",
  ".php",
  ".cs",
  ".swift",
  ".kt",
  ".kts",
  ".scala",
  ".sh",
  ".bash",
  ".zsh",
  ".lua",
  ".r",
  ".m",
  ".mm",
  ".pl",
  ".pm",
]);

/**
 * Patterns that indicate the start of a function or class definition.
 * Used to detect logical boundaries in code files.
 */
const CODE_BOUNDARY_PATTERNS = [
  /^export\s+default\s+(?:function|class)\b/,
  /^export\s+(?:async\s+)?function\b/,
  /^export\s+(?:abstract\s+)?class\b/,
  /^export\s+(?:const|let|var)\b/,
  /^export\s+interface\b/,
  /^export\s+type\b/,
  /^export\s+enum\b/,
  /^(?:async\s+)?function\b/,
  /^(?:abstract\s+)?class\b/,
  /^(?:const|let|var)\b/,
  /^interface\b/,
  /^type\b/,
  /^enum\b/,
  /^def\b/,
  /^(?:public|private|protected)\b/,
  /^(?:static)\b/,
  /^@\w+/,
];

/**
 * Estimate token count for a piece of text using a simple local heuristic.
 * Splits on whitespace, counts tokens, and applies a ~1.3x multiplier
 * to approximate subword tokenization.
 */
export function estimateTokens(text: string): number {
  if (!text || text.trim().length === 0) {
    return 0;
  }
  const words = text.split(/\s+/).filter((w) => w.length > 0);
  return Math.ceil(words.length * 1.3);
}

/**
 * Determine whether a file path refers to a code file based on its extension.
 */
function isCodeFile(filePath: string): boolean {
  const dotIndex = filePath.lastIndexOf(".");
  if (dotIndex === -1) {
    return false;
  }
  const ext = filePath.slice(dotIndex).toLowerCase();
  return CODE_EXTENSIONS.has(ext);
}

/**
 * Check if a line matches a code boundary pattern (function/class definition start).
 */
function isCodeBoundary(line: string): boolean {
  const trimmed = line.trimStart();
  return CODE_BOUNDARY_PATTERNS.some((pattern) => pattern.test(trimmed));
}

/**
 * Create a ContextChunk from a set of lines.
 */
function createChunk(
  lines: string[],
  startLine: number,
  source: ContextSource
): ContextChunk {
  const endLine = startLine + lines.length - 1;
  return {
    id: `${source.filePath}:${startLine}-${endLine}`,
    sourceLabel: source.label,
    filePath: source.filePath,
    content: lines.join("\n"),
    startLine,
    endLine,
    tokenCount: 0,
    relevanceScore: 0,
    classification: null,
  };
}

/**
 * Split a single line into multiple sub-lines at word boundaries
 * so that each sub-line does not exceed maxChunkTokens.
 */
function splitLineAtWordBoundaries(
  line: string,
  maxChunkTokens: number
): string[] {
  const words = line.split(/(\s+)/);
  const subLines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current + word;
    if (estimateTokens(candidate) > maxChunkTokens && current.length > 0) {
      subLines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }

  if (current.length > 0) {
    subLines.push(current);
  }

  return subLines.length > 0 ? subLines : [line];
}

/**
 * Split a segment of lines into smaller chunks at line boundaries
 * so that each chunk does not exceed maxChunkTokens.
 * If a single line exceeds maxChunkTokens, it is further split at word boundaries.
 */
function splitAtLineBoundaries(
  lines: string[],
  startLine: number,
  source: ContextSource,
  maxChunkTokens: number
): ContextChunk[] {
  const chunks: ContextChunk[] = [];
  let currentLines: string[] = [];
  let currentStart = startLine;

  for (let i = 0; i < lines.length; i++) {
    const lineTokens = estimateTokens(lines[i]);

    // If a single line exceeds the limit, split it at word boundaries
    if (lineTokens > maxChunkTokens) {
      // Flush any accumulated lines first
      if (currentLines.length > 0) {
        chunks.push(createChunk(currentLines, currentStart, source));
        currentLines = [];
      }

      const subLines = splitLineAtWordBoundaries(lines[i], maxChunkTokens);
      for (const subLine of subLines) {
        chunks.push(createChunk([subLine], startLine + i, source));
      }
      currentStart = startLine + i + 1;
      continue;
    }

    const candidateLines = [...currentLines, lines[i]];
    const candidateTokens = estimateTokens(candidateLines.join("\n"));

    if (candidateTokens > maxChunkTokens && currentLines.length > 0) {
      // Flush current accumulated lines as a chunk
      chunks.push(createChunk(currentLines, currentStart, source));
      currentLines = [lines[i]];
      currentStart = startLine + i;
    } else {
      currentLines = candidateLines;
    }
  }

  // Flush remaining lines
  if (currentLines.length > 0) {
    chunks.push(createChunk(currentLines, currentStart, source));
  }

  return chunks;
}

/**
 * Split code content at function/class definition boundaries and blank lines.
 * Falls back to line-boundary splitting if a segment exceeds maxChunkTokens.
 */
function chunkCodeFile(
  source: ContextSource,
  maxChunkTokens: number
): ContextChunk[] {
  const lines = source.content.split("\n");
  const segments: { lines: string[]; startLine: number }[] = [];

  let currentLines: string[] = [];
  let currentStart = 1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1; // 1-indexed

    // Check if this line is a boundary (function/class definition or blank line separator)
    const isBoundary = isCodeBoundary(line);
    const isBlankLine = line.trim() === "";

    if (
      (isBoundary || isBlankLine) &&
      currentLines.length > 0
    ) {
      // If it's a blank line, include it in the current segment and flush
      if (isBlankLine) {
        currentLines.push(line);
        segments.push({ lines: [...currentLines], startLine: currentStart });
        currentLines = [];
        currentStart = lineNum + 1;
      } else {
        // Code boundary: flush current segment, start new one with this line
        segments.push({ lines: [...currentLines], startLine: currentStart });
        currentLines = [line];
        currentStart = lineNum;
      }
    } else {
      currentLines.push(line);
      if (currentLines.length === 1 && currentStart !== lineNum) {
        currentStart = lineNum;
      }
    }
  }

  // Flush remaining lines
  if (currentLines.length > 0) {
    segments.push({ lines: currentLines, startLine: currentStart });
  }

  // Now merge small adjacent segments and split large ones
  const chunks: ContextChunk[] = [];
  let mergedLines: string[] = [];
  let mergedStart = segments.length > 0 ? segments[0].startLine : 1;

  for (const segment of segments) {
    const candidateLines = [...mergedLines, ...segment.lines];
    const candidateTokens = estimateTokens(candidateLines.join("\n"));

    if (candidateTokens > maxChunkTokens) {
      // Flush what we have so far
      if (mergedLines.length > 0) {
        const mergedTokens = estimateTokens(mergedLines.join("\n"));
        if (mergedTokens > maxChunkTokens) {
          chunks.push(
            ...splitAtLineBoundaries(
              mergedLines,
              mergedStart,
              source,
              maxChunkTokens
            )
          );
        } else {
          chunks.push(createChunk(mergedLines, mergedStart, source));
        }
      }

      // Check if this segment alone exceeds the limit
      const segmentTokens = estimateTokens(segment.lines.join("\n"));
      if (segmentTokens > maxChunkTokens) {
        chunks.push(
          ...splitAtLineBoundaries(
            segment.lines,
            segment.startLine,
            source,
            maxChunkTokens
          )
        );
        mergedLines = [];
        mergedStart = segment.startLine + segment.lines.length;
      } else {
        mergedLines = segment.lines;
        mergedStart = segment.startLine;
      }
    } else {
      if (mergedLines.length === 0) {
        mergedStart = segment.startLine;
      }
      mergedLines = candidateLines;
    }
  }

  // Flush remaining merged lines
  if (mergedLines.length > 0) {
    const mergedTokens = estimateTokens(mergedLines.join("\n"));
    if (mergedTokens > maxChunkTokens) {
      chunks.push(
        ...splitAtLineBoundaries(
          mergedLines,
          mergedStart,
          source,
          maxChunkTokens
        )
      );
    } else {
      chunks.push(createChunk(mergedLines, mergedStart, source));
    }
  }

  return chunks;
}

/**
 * Split text content at paragraph breaks (double newlines).
 * Falls back to line-boundary splitting if a paragraph exceeds maxChunkTokens.
 */
function chunkTextFile(
  source: ContextSource,
  maxChunkTokens: number
): ContextChunk[] {
  // Split on double newlines to get paragraphs
  const lines = source.content.split("\n");
  const paragraphs: { lines: string[]; startLine: number }[] = [];

  let currentLines: string[] = [];
  let currentStart = 1;
  let prevWasBlank = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;
    const isBlank = line.trim() === "";

    if (isBlank && prevWasBlank && currentLines.length > 0) {
      // Double blank line detected — flush current paragraph
      paragraphs.push({ lines: [...currentLines], startLine: currentStart });
      currentLines = [];
      currentStart = lineNum + 1;
      prevWasBlank = false;
    } else {
      currentLines.push(line);
      if (currentLines.length === 1 && currentStart !== lineNum) {
        currentStart = lineNum;
      }
      prevWasBlank = isBlank;
    }
  }

  if (currentLines.length > 0) {
    paragraphs.push({ lines: currentLines, startLine: currentStart });
  }

  // Merge small paragraphs and split large ones
  const chunks: ContextChunk[] = [];
  let mergedLines: string[] = [];
  let mergedStart = paragraphs.length > 0 ? paragraphs[0].startLine : 1;

  for (const para of paragraphs) {
    const candidateLines = [...mergedLines, ...para.lines];
    const candidateTokens = estimateTokens(candidateLines.join("\n"));

    if (candidateTokens > maxChunkTokens) {
      if (mergedLines.length > 0) {
        const mergedTokens = estimateTokens(mergedLines.join("\n"));
        if (mergedTokens > maxChunkTokens) {
          chunks.push(
            ...splitAtLineBoundaries(
              mergedLines,
              mergedStart,
              source,
              maxChunkTokens
            )
          );
        } else {
          chunks.push(createChunk(mergedLines, mergedStart, source));
        }
      }

      const paraTokens = estimateTokens(para.lines.join("\n"));
      if (paraTokens > maxChunkTokens) {
        chunks.push(
          ...splitAtLineBoundaries(
            para.lines,
            para.startLine,
            source,
            maxChunkTokens
          )
        );
        mergedLines = [];
        mergedStart = para.startLine + para.lines.length;
      } else {
        mergedLines = para.lines;
        mergedStart = para.startLine;
      }
    } else {
      if (mergedLines.length === 0) {
        mergedStart = para.startLine;
      }
      mergedLines = candidateLines;
    }
  }

  if (mergedLines.length > 0) {
    const mergedTokens = estimateTokens(mergedLines.join("\n"));
    if (mergedTokens > maxChunkTokens) {
      chunks.push(
        ...splitAtLineBoundaries(
          mergedLines,
          mergedStart,
          source,
          maxChunkTokens
        )
      );
    } else {
      chunks.push(createChunk(mergedLines, mergedStart, source));
    }
  }

  return chunks;
}

/**
 * ChunkingEngine splits ContextSources into ContextChunks at logical boundaries.
 */
export class ChunkingEngine {
  /**
   * Split each ContextSource into one or more ContextChunks.
   *
   * - Code files are split at function/class definition boundaries and blank lines.
   * - Text files are split at paragraph breaks (double newlines).
   * - Falls back to line-boundary splitting if a segment exceeds maxChunkTokens.
   * - Produces exactly one chunk if the source is smaller than maxChunkTokens.
   */
  chunk(sources: ContextSource[], config: ChunkingConfig): ContextChunk[] {
    const allChunks: ContextChunk[] = [];

    for (const source of sources) {
      const sourceTokens = estimateTokens(source.content);

      // If the entire source fits in one chunk, produce exactly one chunk
      if (sourceTokens <= config.maxChunkTokens) {
        const lines = source.content.split("\n");
        allChunks.push(createChunk(lines, 1, source));
        continue;
      }

      // Split based on file type
      if (isCodeFile(source.filePath)) {
        allChunks.push(...chunkCodeFile(source, config.maxChunkTokens));
      } else {
        allChunks.push(...chunkTextFile(source, config.maxChunkTokens));
      }
    }

    return allChunks;
  }
}
