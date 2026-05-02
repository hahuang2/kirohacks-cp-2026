# Implementation Plan: ContextLens

## Overview

ContextLens is a VS Code extension that provides a transparent context inspection and optimization pipeline. Implementation follows an incremental approach: project scaffolding → core data models → pipeline components (in execution order) → serialization → sidebar webview UI → pipeline orchestration → extension registration and wiring. Each pipeline component is implemented with its corresponding property-based and unit tests before moving to the next, ensuring correctness at every stage.

## Tasks

- [x] 1. Project scaffolding and core setup
  - [x] 1.1 Initialize VS Code extension project structure
    - Create directory structure: `src/`, `src/components/`, `src/models/`, `src/webview/`, `src/test/`
    - Create `package.json` with VS Code extension manifest, including `contributes.commands` for "Analyze Context" and `contributes.viewsContainers`/`contributes.views` for the sidebar
    - Create `tsconfig.json` configured for VS Code extension development
    - Create `esbuild.config.js` (or `.mjs`) for bundling the extension
    - Set up Vitest configuration (`vitest.config.ts`) with fast-check available
    - _Requirements: 12.1, 15.1_

  - [x] 1.2 Define core data models and TypeScript interfaces
    - Create `src/models/types.ts` with all core types: `SourceLabel`, `ClassificationLabel`, `ContextSource`, `ContextChunk`, `MemoryBlock`, `OptimizedContext`, `PipelineResult`
    - Create `src/models/config.ts` with configuration types: `ChunkingConfig`, `ScoringConfig`, `ClassificationConfig`, `PipelineConfig` with default values
    - _Requirements: 2.1, 2.4, 4.1, 5.1, 6.2, 7.1, 13.1, 14.1_

- [x] 2. Implement ContextCollector
  - [x] 2.1 Implement ContextCollector component
    - Create `src/components/contextCollector.ts`
    - Implement `collect()` method that reads open editor documents via `vscode.workspace.textDocuments` and `vscode.window.visibleTextEditors`
    - Detect active text selection via `vscode.window.activeTextEditor.selection` and create a `ContextSource` with label `"selection"`
    - Collect active file content as a `ContextSource` with label `"active_file"`
    - Collect all other open file contents as `ContextSource` objects with label `"open_file"`
    - Show a VS Code notification if no sources are available and return an empty array
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_

  - [x] 2.2 Write unit tests for ContextCollector
    - Test selection exists → source with label "selection"
    - Test active editor → source with label "active_file"
    - Test other open files → sources with label "open_file"
    - Test no open files → notification shown, empty result
    - Mock VS Code API (`vscode.workspace.textDocuments`, `vscode.window.activeTextEditor`)
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_

- [x] 3. Implement ChunkingEngine
  - [x] 3.1 Implement ChunkingEngine component
    - Create `src/components/chunkingEngine.ts`
    - Implement `chunk(sources, config)` method that splits each `ContextSource` into `ContextChunk` objects
    - Split code files at function/class definition boundaries and blank line separators
    - Split text files at paragraph breaks (double newlines)
    - Fall back to line-boundary splitting if a logical segment exceeds `maxChunkTokens`
    - Produce exactly one chunk if the source is smaller than `maxChunkTokens`
    - Assign unique IDs to each chunk (`{filePath}:{startLine}-{endLine}`)
    - Preserve `sourceLabel` and `filePath` on each chunk
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_

  - [x] 3.2 Write property test: Chunking produces valid chunks (Property 1)
    - **Property 1: Chunking produces valid chunks**
    - Generate random `ContextSource` content and `ChunkingConfig`
    - Verify: at least one chunk per source, every chunk tokenCount <= maxChunkTokens, sourceLabel and filePath preserved
    - **Validates: Requirements 2.1, 2.2, 2.4**

  - [x] 3.3 Write property test: Small sources produce exactly one chunk (Property 2)
    - **Property 2: Small sources produce exactly one chunk**
    - Generate random content smaller than `maxChunkTokens`
    - Verify: exactly one `ContextChunk` produced for that source
    - **Validates: Requirements 2.5**

  - [x] 3.4 Write unit tests for ChunkingEngine
    - Test code with function boundaries splits at function definitions
    - Test code with class boundaries splits at class definitions
    - Test text with paragraph breaks splits at double newlines
    - Test chunk metadata (sourceLabel, filePath, startLine, endLine) is correct
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_

- [x] 4. Implement TokenEstimator
  - [x] 4.1 Implement TokenEstimator component
    - Create `src/components/tokenEstimator.ts`
    - Implement `estimate(text)` using a local heuristic: split on whitespace and punctuation, count tokens, apply ~1.3x multiplier for subword tokenization
    - Implement `estimateChunks(chunks)` that populates `tokenCount` on each chunk
    - Implement `totalTokens(chunks)` that returns the sum of all chunk `tokenCount` values
    - No external API calls — fully local
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 15.2_

  - [x] 4.2 Write property test: Token estimation consistency (Property 3)
    - **Property 3: Token estimation consistency**
    - Generate random non-empty text chunks
    - Verify: each chunk has `tokenCount > 0`, and `totalTokens` equals the sum of individual `tokenCount` values
    - **Validates: Requirements 3.1, 3.2**

  - [x] 4.3 Write unit tests for TokenEstimator
    - Test known English text produces estimate within 10% of reference token count
    - Test known code text produces estimate within 10% of reference token count
    - Test empty string edge case
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 15.2_

- [x] 5. Checkpoint — Verify chunking and token estimation
  - Ensure all tests pass, ask the user if questions arise.

- [x] 6. Implement ScoringEngine
  - [x] 6.1 Implement ScoringEngine component
    - Create `src/components/scoringEngine.ts`
    - Implement `score(chunks, activeFileContent, config)` method
    - Compute keyword overlap using Jaccard similarity between chunk tokens and active file tokens (default weight 0.4)
    - Compute recency by normalizing `lastEdited` timestamps to [0, 1] scale (default weight 0.3)
    - Compute source priority: selection=1.0, active_file=0.8, open_file=0.3 (default weight 0.3)
    - Final score = weighted sum, clamped to [0.0, 1.0]
    - Ensure deterministic output for identical inputs
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 15.3_

  - [x] 6.2 Write property test: Scores bounded in valid range (Property 4)
    - **Property 4: Scores bounded in valid range**
    - Generate random chunks and `ScoringConfig`
    - Verify: all `relevanceScore` values are in [0.0, 1.0]
    - **Validates: Requirements 4.1**

  - [x] 6.3 Write property test: Keyword overlap increases score (Property 5)
    - **Property 5: Keyword overlap increases score**
    - Generate chunk pairs with controlled keyword overlap, same recency and source priority
    - Verify: higher keyword overlap → higher or equal `relevanceScore`
    - **Validates: Requirements 4.2**

  - [x] 6.4 Write property test: Recency increases score (Property 6)
    - **Property 6: Recency increases score**
    - Generate chunk pairs with different `lastEdited` timestamps, same content and source label
    - Verify: more recent → higher or equal `relevanceScore`
    - **Validates: Requirements 4.3**

  - [x] 6.5 Write property test: Source priority ordering (Property 7)
    - **Property 7: Source priority ordering**
    - Generate identical chunks with labels "selection", "active_file", "open_file", same content and recency
    - Verify: selection score >= active_file score >= open_file score
    - **Validates: Requirements 4.4**

  - [x] 6.6 Write property test: Scoring determinism (Property 8)
    - **Property 8: Scoring determinism**
    - Generate random chunks, active file content, and `ScoringConfig`
    - Run scorer twice with identical inputs
    - Verify: identical `relevanceScore` values for every chunk
    - **Validates: Requirements 4.5**

  - [x] 6.7 Write unit tests for ScoringEngine
    - Test known inputs produce expected scores (regression tests)
    - Test edge cases: empty active file, single chunk, all same timestamps
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5_

- [x] 7. Implement Classifier
  - [x] 7.1 Implement Classifier component
    - Create `src/components/classifier.ts`
    - Implement `classify(chunks, config)` method
    - Assign "keep" if `relevanceScore >= keepThreshold`
    - Assign "drop" if `relevanceScore <= dropThreshold`
    - Assign "compress" otherwise
    - Validate thresholds: if `keepThreshold <= dropThreshold`, log error and apply defaults (0.7 / 0.3)
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5_

  - [x] 7.2 Write property test: Classification correctness (Property 9)
    - **Property 9: Classification correctness**
    - Generate random `relevanceScore` values and valid `ClassificationConfig` (keepThreshold > dropThreshold)
    - Verify: each chunk gets exactly one label matching the threshold rules
    - **Validates: Requirements 5.1, 5.2, 5.3, 5.4**

  - [x] 7.3 Write unit tests for Classifier
    - Test invalid thresholds (keepThreshold <= dropThreshold) → defaults applied, error logged
    - Test boundary values: score exactly at keepThreshold, exactly at dropThreshold
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5_

- [x] 8. Implement MemoryBlockGenerator
  - [x] 8.1 Implement MemoryBlockGenerator component
    - Create `src/components/memoryBlockGenerator.ts`
    - Implement `generate(chunks)` method that receives chunks classified as "compress" or "drop"
    - Extract "task" from the highest-scoring chunk's content (first sentence or summary)
    - Scan chunk content for technology keywords to populate "stack"
    - Identify constraint patterns (lines with "must", "should not", "limit", "require") for "constraints" array
    - Identify issue patterns (lines with "bug", "issue", "TODO", "FIXME", "HACK") for "known_issues" array
    - Default to empty string or empty array for fields with no meaningful data
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6_

  - [x] 8.2 Write property test: Memory block structure validity (Property 10)
    - **Property 10: Memory block structure validity**
    - Generate random chunks (including empty sets)
    - Verify: output `MemoryBlock` has `task` as string, `stack` as string, `constraints` as string array, `known_issues` as string array — none null or undefined
    - **Validates: Requirements 6.2, 6.6**

  - [x] 8.3 Write unit tests for MemoryBlockGenerator
    - Test chunks with known patterns → expected task, stack, constraints, known_issues
    - Test empty chunk set → empty/default memory block fields
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6_

- [x] 9. Checkpoint — Verify scoring, classification, and memory block generation
  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. Implement OptimizedContextAssembler
  - [x] 10.1 Implement OptimizedContextAssembler component
    - Create `src/components/optimizedContextAssembler.ts`
    - Implement `assemble(keptChunks, memoryBlock, originalTotalTokens)` method
    - Sort kept chunks by `relevanceScore` in descending order
    - Place the memory block at the beginning of the output
    - Compute `totalTokens` of the optimized context (memory block tokens + kept chunk tokens)
    - Compute `reductionPercentage`: `((originalTotal - optimizedTotal) / originalTotal) * 100`
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5_

  - [x] 10.2 Write property test: Optimized context assembly correctness (Property 11)
    - **Property 11: Optimized context assembly correctness**
    - Generate random classified chunks and a `MemoryBlock`
    - Verify: `keptChunks` contains exactly the "keep"-classified chunks, ordered by `relevanceScore` descending
    - **Validates: Requirements 7.1, 7.2**

  - [x] 10.3 Write property test: Optimized context metrics correctness (Property 12)
    - **Property 12: Optimized context metrics correctness**
    - Generate random token counts and kept chunks
    - Verify: `totalTokens` equals sum of memory block tokens + kept chunk tokens
    - Verify: `reductionPercentage` equals `((originalTotalTokens - totalTokens) / originalTotalTokens) * 100`
    - **Validates: Requirements 7.4, 7.5**

  - [x] 10.4 Write unit tests for OptimizedContextAssembler
    - Test chunks are sorted by relevance score descending
    - Test reduction percentage calculation with known values
    - Test edge case: no kept chunks
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5_

- [x] 11. Implement Serialization
  - [x] 11.1 Implement ChunkSerializer and MemoryBlockSerializer
    - Create `src/components/serializers.ts`
    - Implement `ChunkSerializer.serialize(chunk)` using `JSON.stringify`
    - Implement `ChunkSerializer.deserialize(json)` using `JSON.parse` with field validation (type checks for all required fields)
    - Implement `MemoryBlockSerializer.serialize(block)` using `JSON.stringify`
    - Implement `MemoryBlockSerializer.deserialize(json)` using `JSON.parse` with field validation (constraints and known_issues must be string arrays)
    - Throw descriptive errors for malformed or missing fields
    - _Requirements: 13.1, 13.2, 13.3, 14.1, 14.2, 14.3_

  - [x] 11.2 Write property test: ContextChunk serialization round-trip (Property 13)
    - **Property 13: ContextChunk serialization round-trip**
    - Generate random valid `ContextChunk` objects using fast-check arbitraries
    - Verify: `deserialize(serialize(chunk))` produces an object equivalent to the original
    - **Validates: Requirements 13.1, 13.2, 13.3**

  - [x] 11.3 Write property test: MemoryBlock serialization round-trip (Property 14)
    - **Property 14: MemoryBlock serialization round-trip**
    - Generate random valid `MemoryBlock` objects using fast-check arbitraries
    - Verify: `deserialize(serialize(block))` produces an object equivalent to the original
    - **Validates: Requirements 14.1, 14.2, 14.3**

  - [x] 11.4 Write unit tests for serializers
    - Test malformed JSON throws descriptive error
    - Test missing required fields throws descriptive error
    - Test invalid field types (e.g., constraints not an array) throws error
    - _Requirements: 13.1, 13.2, 13.3, 14.1, 14.2, 14.3_

- [x] 12. Checkpoint — Verify assembly and serialization
  - Ensure all tests pass, ask the user if questions arise.

- [x] 13. Implement PipelineOrchestrator
  - [x] 13.1 Implement PipelineOrchestrator component
    - Create `src/components/pipelineOrchestrator.ts`
    - Implement `execute()` method that runs the pipeline stages in order: Collect → Chunk → Estimate → Score → Classify → Generate Memory → Assemble
    - Pass each stage's output as input to the next stage
    - On failure at any stage, halt the pipeline and display a VS Code error notification identifying the failed stage and error message
    - On success, return the complete `PipelineResult`
    - _Requirements: 12.1, 12.2, 12.3_

  - [x] 13.2 Write unit tests for PipelineOrchestrator
    - Test stages execute in correct order (using mocked stage components)
    - Test stage failure halts pipeline and shows error notification with stage name
    - Test successful pipeline returns complete `PipelineResult`
    - _Requirements: 12.1, 12.2, 12.3_

- [x] 14. Implement Sidebar Webview UI
  - [x] 14.1 Implement SidebarWebviewProvider
    - Create `src/webview/sidebarWebviewProvider.ts`
    - Implement `vscode.WebviewViewProvider` interface with `resolveWebviewView()` method
    - Implement `postResult(result)` method that sends `PipelineResult` to the webview via `postMessage`
    - Set up webview HTML content with CSP (Content Security Policy) headers
    - Load the webview JavaScript and CSS
    - _Requirements: 12.4, 8.1_

  - [x] 14.2 Implement webview HTML/CSS/JS for all four UI panels
    - Create `src/webview/main.js` (webview script) and `src/webview/styles.css`
    - **Context Sources Panel**: List each source with label, file path, and token count; use distinct icons/labels for "selection", "active_file", "open_file"
    - **Token Breakdown Panel**: Display total token count, per-source token counts (absolute + percentage), and a proportional bar chart
    - **Optimization Results Panel**: List each chunk with colored classification badge (green=keep, yellow=compress, red=drop), relevance score, and summary counts per category
    - **Final Context Preview Panel**: Display full optimized context text, token count, reduction percentage, and before/after token comparison
    - Listen for `pipelineResult` messages from the extension host and render all panels
    - _Requirements: 8.1, 8.2, 8.3, 9.1, 9.2, 9.3, 10.1, 10.2, 10.3, 10.4, 11.1, 11.2, 11.3_

  - [x] 14.3 Write unit tests for SidebarWebviewProvider
    - Test `postResult` sends correct message structure to webview
    - Test `resolveWebviewView` sets up webview HTML content
    - _Requirements: 12.4_

- [x] 15. Extension registration and wiring
  - [x] 15.1 Implement extension activation and command registration
    - Create or update `src/extension.ts` with `activate()` and `deactivate()` functions
    - Register the "Analyze Context" command (`contextlens.analyzeContext`) that creates a `PipelineOrchestrator` and calls `execute()`
    - Register the `SidebarWebviewProvider` with `vscode.window.registerWebviewViewProvider`
    - Wire the pipeline result to `SidebarWebviewProvider.postResult()` on successful execution
    - _Requirements: 12.1, 12.4_

  - [x] 15.2 Write integration tests for end-to-end pipeline
    - Test full pipeline execution with realistic workspace data (mocked VS Code API)
    - Test command trigger → pipeline execution → webview receives results
    - Test error scenario: stage failure → error notification displayed
    - _Requirements: 12.1, 12.2, 12.3, 12.4_

- [x] 16. Final checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation at key milestones
- Property tests validate the 14 universal correctness properties defined in the design document using fast-check
- Unit tests validate specific examples, edge cases, and integration points
- All pipeline components operate locally without external API calls (Requirement 15)
- The webview UI uses plain HTML/CSS/JS with no framework, per the design's MVP scope
