/**
 * PipelineOrchestrator — executes the full context processing pipeline
 * in sequence and handles errors at each stage.
 *
 * Pipeline stages (in order):
 *  1. Collect    — gather context sources from the workspace
 *  2. Chunk      — split sources into manageable chunks
 *  3. Estimate   — approximate token counts per chunk
 *  4. Score      — assign relevance scores to chunks
 *  5. Classify   — label chunks as keep/compress/drop
 *  6. Generate   — build a memory block from compress/drop chunks
 *  7. Assemble   — combine kept chunks and memory block into optimized context
 *
 * On failure at any stage, halts the pipeline and displays a VS Code
 * error notification identifying the failed stage and error message.
 *
 * Requirements: 12.1, 12.2, 12.3
 */

import * as vscode from "vscode";
import {
  ContextSource,
  ContextChunk,
  MemoryBlock,
  OptimizedContext,
  PipelineResult,
} from "../models/types";
import {
  DEFAULT_CHUNKING_CONFIG,
  DEFAULT_SCORING_CONFIG,
  DEFAULT_CLASSIFICATION_CONFIG,
  ChunkingConfig,
  ScoringConfig,
  ClassificationConfig,
} from "../models/config";
import { ContextCollector } from "./contextCollector";
import { ChunkingEngine } from "./chunkingEngine";
import { TokenEstimator } from "./tokenEstimator";
import { ScoringEngine } from "./scoringEngine";
import { Classifier } from "./classifier";
import { MemoryBlockGenerator } from "./memoryBlockGenerator";
import { OptimizedContextAssembler } from "./optimizedContextAssembler";

/**
 * Dependencies that can be injected into the PipelineOrchestrator
 * for testing purposes. Each field is optional — when omitted,
 * the orchestrator creates a default instance.
 */
export interface PipelineDependencies {
  contextCollector?: ContextCollector;
  chunkingEngine?: ChunkingEngine;
  tokenEstimator?: TokenEstimator;
  scoringEngine?: ScoringEngine;
  classifier?: Classifier;
  memoryBlockGenerator?: MemoryBlockGenerator;
  optimizedContextAssembler?: OptimizedContextAssembler;
  chunkingConfig?: ChunkingConfig;
  scoringConfig?: ScoringConfig;
  classificationConfig?: ClassificationConfig;
}

/**
 * Orchestrates the full context processing pipeline.
 *
 * Accepts optional dependency overrides via the constructor for testability.
 * When no overrides are provided, uses default component instances and configs.
 */
export class PipelineOrchestrator {
  private contextCollector: ContextCollector;
  private chunkingEngine: ChunkingEngine;
  private tokenEstimator: TokenEstimator;
  private scoringEngine: ScoringEngine;
  private classifier: Classifier;
  private memoryBlockGenerator: MemoryBlockGenerator;
  private optimizedContextAssembler: OptimizedContextAssembler;
  private chunkingConfig: ChunkingConfig;
  private scoringConfig: ScoringConfig;
  private classificationConfig: ClassificationConfig;

  constructor(deps?: PipelineDependencies) {
    this.contextCollector = deps?.contextCollector ?? new ContextCollector();
    this.chunkingEngine = deps?.chunkingEngine ?? new ChunkingEngine();
    this.tokenEstimator = deps?.tokenEstimator ?? new TokenEstimator();
    this.scoringEngine = deps?.scoringEngine ?? new ScoringEngine();
    this.classifier = deps?.classifier ?? new Classifier();
    this.memoryBlockGenerator =
      deps?.memoryBlockGenerator ?? new MemoryBlockGenerator();
    this.optimizedContextAssembler =
      deps?.optimizedContextAssembler ?? new OptimizedContextAssembler();
    this.chunkingConfig = deps?.chunkingConfig ?? DEFAULT_CHUNKING_CONFIG;
    this.scoringConfig = deps?.scoringConfig ?? DEFAULT_SCORING_CONFIG;
    this.classificationConfig =
      deps?.classificationConfig ?? DEFAULT_CLASSIFICATION_CONFIG;
  }

  /**
   * Execute the full pipeline.
   *
   * Runs each stage in order, passing outputs forward. On failure at any
   * stage, halts and shows a VS Code error notification with the stage
   * name and error message.
   *
   * @returns The complete PipelineResult on success.
   * @throws The original error after displaying the notification.
   */
  async execute(): Promise<PipelineResult> {
    // Stage 1: Collect
    let sources: ContextSource[];
    try {
      sources = this.contextCollector.collect();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error);
      vscode.window.showErrorMessage(
        `ContextLens pipeline failed at stage "Collect": ${message}`
      );
      throw error;
    }

    // Stage 2: Chunk
    let chunks: ContextChunk[];
    try {
      chunks = this.chunkingEngine.chunk(sources, this.chunkingConfig);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error);
      vscode.window.showErrorMessage(
        `ContextLens pipeline failed at stage "Chunk": ${message}`
      );
      throw error;
    }

    // Stage 3: Estimate
    try {
      chunks = this.tokenEstimator.estimateChunks(chunks);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error);
      vscode.window.showErrorMessage(
        `ContextLens pipeline failed at stage "Estimate": ${message}`
      );
      throw error;
    }

    // Compute original total tokens before any filtering
    const originalTotalTokens = this.tokenEstimator.totalTokens(chunks);

    // Stage 4: Score
    // Find the active file content for keyword overlap scoring
    const activeFileSource = sources.find((s) => s.label === "active_file");
    const activeFileContent = activeFileSource?.content ?? "";

    try {
      chunks = this.scoringEngine.score(
        chunks,
        activeFileContent,
        this.scoringConfig,
        sources
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error);
      vscode.window.showErrorMessage(
        `ContextLens pipeline failed at stage "Score": ${message}`
      );
      throw error;
    }

    // Stage 5: Classify
    try {
      chunks = this.classifier.classify(chunks, this.classificationConfig);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error);
      vscode.window.showErrorMessage(
        `ContextLens pipeline failed at stage "Classify": ${message}`
      );
      throw error;
    }

    // Separate chunks by classification
    const keepChunks = chunks.filter((c) => c.classification === "keep");
    const compressChunks = chunks.filter((c) => c.classification === "compress");
    const compressAndDropChunks = chunks.filter(
      (c) => c.classification === "compress" || c.classification === "drop"
    );

    // Stage 6: Generate Memory Block
    let memoryBlock: MemoryBlock;
    try {
      memoryBlock = this.memoryBlockGenerator.generate(compressAndDropChunks);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error);
      vscode.window.showErrorMessage(
        `ContextLens pipeline failed at stage "Generate Memory": ${message}`
      );
      throw error;
    }

    // Stage 7: Assemble
    let optimizedContext: OptimizedContext;
    try {
      optimizedContext = this.optimizedContextAssembler.assemble(
        keepChunks,
        memoryBlock,
        originalTotalTokens,
        compressChunks
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error);
      vscode.window.showErrorMessage(
        `ContextLens pipeline failed at stage "Assemble": ${message}`
      );
      throw error;
    }

    return {
      sources,
      chunks,
      memoryBlock,
      optimizedContext,
    };
  }
}
