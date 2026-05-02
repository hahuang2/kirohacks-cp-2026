/**
 * Configuration types and defaults for the ContextLens pipeline.
 *
 * Each pipeline stage that accepts configuration has a dedicated
 * config interface and a corresponding default constant.
 */

/** Configuration for the ChunkingEngine. */
export interface ChunkingConfig {
  /** Maximum number of tokens per chunk. */
  maxChunkTokens: number;
}

/** Configuration for the ScoringEngine. */
export interface ScoringConfig {
  /** Weight for keyword overlap factor (0–1). */
  keywordWeight: number;
  /** Weight for recency factor (0–1). */
  recencyWeight: number;
  /** Weight for source priority factor (0–1). */
  priorityWeight: number;
}

/** Configuration for the Classifier. */
export interface ClassificationConfig {
  /** Minimum score to classify a chunk as "keep". */
  keepThreshold: number;
  /** Maximum score to classify a chunk as "drop". */
  dropThreshold: number;
}

/** Combined pipeline configuration. */
export interface PipelineConfig {
  chunking: ChunkingConfig;
  scoring: ScoringConfig;
  classification: ClassificationConfig;
}

/** Default chunking configuration. */
export const DEFAULT_CHUNKING_CONFIG: ChunkingConfig = {
  maxChunkTokens: 500,
};

/** Default scoring configuration. */
export const DEFAULT_SCORING_CONFIG: ScoringConfig = {
  keywordWeight: 0.4,
  recencyWeight: 0.3,
  priorityWeight: 0.3,
};

/** Default classification configuration. */
export const DEFAULT_CLASSIFICATION_CONFIG: ClassificationConfig = {
  keepThreshold: 0.7,
  dropThreshold: 0.3,
};

/** Default pipeline configuration combining all stage defaults. */
export const DEFAULT_PIPELINE_CONFIG: PipelineConfig = {
  chunking: DEFAULT_CHUNKING_CONFIG,
  scoring: DEFAULT_SCORING_CONFIG,
  classification: DEFAULT_CLASSIFICATION_CONFIG,
};
