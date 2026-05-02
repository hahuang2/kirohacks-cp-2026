/**
 * Core data models for the ContextLens extension.
 *
 * These types define the data structures used throughout the context
 * processing pipeline: collection, chunking, scoring, classification,
 * memory block generation, and optimized context assembly.
 */

/** Labels identifying the origin of a context source. */
export type SourceLabel = "selection" | "active_file" | "open_file";

/** Classification labels assigned to chunks after scoring. */
export type ClassificationLabel = "keep" | "compress" | "drop";

/** A raw context source collected from the VS Code workspace. */
export interface ContextSource {
  /** The type of source: selection, active file, or open file. */
  label: SourceLabel;
  /** Absolute file path of the source document. */
  filePath: string;
  /** Full text content of the source. */
  content: string;
  /** Unix timestamp in milliseconds of the last edit. */
  lastEdited: number;
}

/** A chunk produced by splitting a context source at logical boundaries. */
export interface ContextChunk {
  /** Unique identifier, typically `{filePath}:{startLine}-{endLine}`. */
  id: string;
  /** Label inherited from the originating ContextSource. */
  sourceLabel: SourceLabel;
  /** File path inherited from the originating ContextSource. */
  filePath: string;
  /** Text content of this chunk. */
  content: string;
  /** Starting line number (inclusive) within the source file. */
  startLine: number;
  /** Ending line number (inclusive) within the source file. */
  endLine: number;
  /** Estimated token count, populated by the TokenEstimator. */
  tokenCount: number;
  /** Relevance score in [0.0, 1.0], populated by the ScoringEngine. */
  relevanceScore: number;
  /** Classification label, populated by the Classifier. Null before classification. */
  classification: ClassificationLabel | null;
}

/** Structured memory block summarizing older or dropped context. */
export interface MemoryBlock {
  /** High-level task description extracted from context. */
  task: string;
  /** Technology stack keywords found in context. */
  stack: string;
  /** Constraint statements extracted from context. */
  constraints: string[];
  /** Known issues, TODOs, and FIXMEs extracted from context. */
  known_issues: string[];
}

/** A compressed snippet — high-signal lines extracted from a compressed chunk. */
export interface CompressedSnippet {
  /** File path of the original chunk. */
  filePath: string;
  /** The high-signal lines extracted from the chunk. */
  lines: string[];
  /** Estimated token count of the snippet. */
  tokenCount: number;
}

/** The final optimized context output combining kept chunks and the memory block. */
export interface OptimizedContext {
  /** Structured summary of compressed/dropped context. */
  memoryBlock: MemoryBlock;
  /** Chunks classified as "keep", ordered by relevanceScore descending. */
  keptChunks: ContextChunk[];
  /** High-signal snippets from compressed chunks. */
  compressedSnippets: CompressedSnippet[];
  /** Total token count of the optimized context. */
  totalTokens: number;
  /** Total token count of the original unoptimized context. */
  originalTotalTokens: number;
  /** Percentage of tokens reduced: ((original - optimized) / original) * 100. */
  reductionPercentage: number;
}

/** Full pipeline result sent to the sidebar webview for display. */
export interface PipelineResult {
  /** All collected context sources. */
  sources: ContextSource[];
  /** All chunks produced by the pipeline (with scores and classifications). */
  chunks: ContextChunk[];
  /** Generated memory block from compressed/dropped chunks. */
  memoryBlock: MemoryBlock;
  /** The final optimized context output. */
  optimizedContext: OptimizedContext;
}
