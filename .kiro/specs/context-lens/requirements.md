# Requirements Document

## Introduction

ContextLens is a VS Code / Kiro-compatible extension that provides developers with transparency and control over the context sent to AI coding assistants. As LLM context windows grow larger, the context assembled by tools like Copilot and Kiro becomes opaque, bloated, and inefficient. ContextLens addresses this by inspecting context sources, estimating token usage, classifying context chunks into keep/compress/drop categories, building structured memory blocks from older context, and assembling an optimized context preview. ContextLens is a context inspection and optimization tool, not a chatbot or AI assistant replacement.

## Glossary

- **Extension_Host**: The backend component running in the VS Code extension host process, responsible for context collection, chunking, token estimation, scoring, classification, memory block generation, and optimized context assembly.
- **Sidebar_Webview**: The frontend component rendered as a VS Code sidebar webview panel, responsible for displaying context sources, token breakdowns, optimization results, and the final context preview.
- **Context_Source**: An origin of context data, such as an open file, a text selection, editor notes, or workspace metadata.
- **Context_Chunk**: A discrete unit of context produced by splitting raw context data into manageable segments for scoring and classification.
- **Token_Estimator**: The subsystem that approximates the number of tokens a given text segment would consume in an LLM context window.
- **Scoring_Engine**: The subsystem that assigns a relevance score to each Context_Chunk based on keyword overlap, recency, and source priority.
- **Classifier**: The subsystem that assigns a classification label (keep, compress, or drop) to each scored Context_Chunk based on configurable threshold rules.
- **Memory_Block**: A structured JSON object that summarizes older or verbose context into a compact representation containing task description, technology stack, constraints, and known issues.
- **Optimized_Context**: The final assembled context output consisting of kept chunks, compressed chunks, and the Memory_Block, ready for preview and use.
- **Analyze_Context_Command**: The user-initiated command that triggers the full context processing pipeline.
- **Classification_Label**: One of three categories assigned to a Context_Chunk: "keep" (retain as-is), "compress" (reduce to summary), or "drop" (exclude from output).
- **Source_Priority**: A ranking system where selected text has the highest priority, the active file has the next highest priority, and other open files have the lowest priority.

## Requirements

### Requirement 1: Context Collection

**User Story:** As a developer, I want ContextLens to collect context from my editor workspace, so that I can see all the sources contributing to my AI assistant's context.

#### Acceptance Criteria

1. WHEN the Analyze_Context_Command is triggered, THE Extension_Host SHALL collect context data from all open editor files in the current workspace.
2. WHEN the Analyze_Context_Command is triggered and a text selection exists, THE Extension_Host SHALL collect the selected text as a distinct Context_Source with the label "selection".
3. WHEN the Analyze_Context_Command is triggered and an active editor file exists, THE Extension_Host SHALL collect the active file content as a distinct Context_Source with the label "active_file".
4. WHEN the Analyze_Context_Command is triggered, THE Extension_Host SHALL collect all other open file contents as Context_Sources with the label "open_file".
5. IF no editor files are open and no text selection exists, THEN THE Extension_Host SHALL display a notification indicating that no context sources are available.

### Requirement 2: Context Chunking

**User Story:** As a developer, I want collected context to be split into manageable chunks, so that each piece can be individually scored and classified.

#### Acceptance Criteria

1. WHEN context data is collected, THE Extension_Host SHALL split each Context_Source into one or more Context_Chunks.
2. THE Extension_Host SHALL produce Context_Chunks that do not exceed a configurable maximum token size.
3. THE Extension_Host SHALL preserve logical boundaries (function definitions, class definitions, or paragraph breaks) when splitting Context_Sources into Context_Chunks.
4. THE Extension_Host SHALL associate each Context_Chunk with its originating Context_Source label and file path.
5. IF a Context_Source contains fewer tokens than the maximum chunk size, THEN THE Extension_Host SHALL produce exactly one Context_Chunk for that Context_Source.

### Requirement 3: Token Estimation

**User Story:** As a developer, I want to see how many tokens each context chunk consumes, so that I can understand the cost of my context.

#### Acceptance Criteria

1. WHEN Context_Chunks are produced, THE Token_Estimator SHALL compute an approximate token count for each Context_Chunk.
2. THE Token_Estimator SHALL compute a total token count across all Context_Chunks.
3. THE Token_Estimator SHALL compute token counts without requiring an external API call.
4. THE Token_Estimator SHALL produce token estimates within 10% of the actual token count for common English and code text.
5. WHEN token estimation completes, THE Token_Estimator SHALL report the per-chunk token counts and the total token count to the Extension_Host.

### Requirement 4: Chunk Scoring

**User Story:** As a developer, I want each context chunk to be scored for relevance, so that the most important context is prioritized.

#### Acceptance Criteria

1. WHEN token estimation completes, THE Scoring_Engine SHALL assign a numeric relevance score between 0.0 and 1.0 to each Context_Chunk.
2. THE Scoring_Engine SHALL factor keyword overlap between the Context_Chunk content and the active file content into the relevance score.
3. THE Scoring_Engine SHALL factor recency (how recently the source file was edited) into the relevance score, with more recently edited sources receiving higher scores.
4. THE Scoring_Engine SHALL factor Source_Priority into the relevance score, where selected text receives the highest weight, the active file receives the next highest weight, and other open files receive the lowest weight.
5. THE Scoring_Engine SHALL produce deterministic scores for identical inputs.

### Requirement 5: Chunk Classification

**User Story:** As a developer, I want each context chunk to be classified as keep, compress, or drop, so that I can see what will be retained, summarized, or removed.

#### Acceptance Criteria

1. WHEN scoring completes, THE Classifier SHALL assign exactly one Classification_Label to each Context_Chunk.
2. THE Classifier SHALL assign the "keep" label to Context_Chunks with a relevance score at or above a configurable keep threshold.
3. THE Classifier SHALL assign the "drop" label to Context_Chunks with a relevance score at or below a configurable drop threshold.
4. THE Classifier SHALL assign the "compress" label to Context_Chunks with a relevance score between the drop threshold and the keep threshold.
5. IF the keep threshold is less than or equal to the drop threshold, THEN THE Classifier SHALL report a configuration error and apply default threshold values.

### Requirement 6: Memory Block Generation

**User Story:** As a developer, I want a structured memory block generated from older context, so that verbose history is replaced with a compact summary preserving key information.

#### Acceptance Criteria

1. WHEN classification completes, THE Extension_Host SHALL generate a Memory_Block from Context_Chunks classified as "compress" or "drop".
2. THE Extension_Host SHALL produce the Memory_Block as a JSON object containing the fields: "task", "stack", "constraints", and "known_issues".
3. THE Extension_Host SHALL extract the "task" field value from the most relevant Context_Chunk content.
4. THE Extension_Host SHALL extract the "constraints" field as an array of constraint strings identified from the context.
5. THE Extension_Host SHALL extract the "known_issues" field as an array of issue strings identified from the context.
6. IF no meaningful information can be extracted for a Memory_Block field, THEN THE Extension_Host SHALL set that field to an empty string or empty array as appropriate.

### Requirement 7: Optimized Context Assembly

**User Story:** As a developer, I want an optimized context assembled from kept chunks and the memory block, so that I can preview a reduced, high-quality context.

#### Acceptance Criteria

1. WHEN the Memory_Block is generated, THE Extension_Host SHALL assemble the Optimized_Context by combining all "keep"-classified Context_Chunks and the Memory_Block.
2. THE Extension_Host SHALL order the kept Context_Chunks by their relevance score in descending order within the Optimized_Context.
3. THE Extension_Host SHALL place the Memory_Block at the beginning of the Optimized_Context.
4. THE Extension_Host SHALL compute the total token count of the Optimized_Context.
5. THE Extension_Host SHALL compute the token reduction percentage as the difference between the original total token count and the Optimized_Context token count, divided by the original total token count.

### Requirement 8: Sidebar UI — Context Sources Display

**User Story:** As a developer, I want to see all collected context sources in the sidebar, so that I know what data is being analyzed.

#### Acceptance Criteria

1. WHEN the Analyze_Context_Command completes, THE Sidebar_Webview SHALL display a "Context Sources" section listing each Context_Source with its label and file path.
2. THE Sidebar_Webview SHALL display the token count next to each Context_Source in the "Context Sources" section.
3. THE Sidebar_Webview SHALL visually distinguish between "selection", "active_file", and "open_file" Context_Sources using distinct icons or labels.

### Requirement 9: Sidebar UI — Token Breakdown Display

**User Story:** As a developer, I want to see a token breakdown in the sidebar, so that I can understand how tokens are distributed across context sources.

#### Acceptance Criteria

1. WHEN the Analyze_Context_Command completes, THE Sidebar_Webview SHALL display a "Token Breakdown" section showing the total token count across all Context_Sources.
2. THE Sidebar_Webview SHALL display the token count per Context_Source as both an absolute number and a percentage of the total.
3. THE Sidebar_Webview SHALL display a visual indicator (such as a bar or chart) representing the proportional token usage of each Context_Source.

### Requirement 10: Sidebar UI — Optimization Results Display

**User Story:** As a developer, I want to see the keep/compress/drop decisions in the sidebar, so that I can understand what the optimizer decided for each chunk.

#### Acceptance Criteria

1. WHEN the Analyze_Context_Command completes, THE Sidebar_Webview SHALL display an "Optimization Results" section listing each Context_Chunk with its assigned Classification_Label.
2. THE Sidebar_Webview SHALL display a colored badge for each Classification_Label: green for "keep", yellow for "compress", and red for "drop".
3. THE Sidebar_Webview SHALL display the relevance score next to each Context_Chunk in the "Optimization Results" section.
4. THE Sidebar_Webview SHALL display summary counts showing the total number of chunks in each classification category.

### Requirement 11: Sidebar UI — Optimized Context Preview

**User Story:** As a developer, I want to preview the final optimized context in the sidebar, so that I can verify the output before using it.

#### Acceptance Criteria

1. WHEN the Analyze_Context_Command completes, THE Sidebar_Webview SHALL display a "Final Context Preview" section showing the full text of the Optimized_Context.
2. THE Sidebar_Webview SHALL display the Optimized_Context token count and the token reduction percentage in the "Final Context Preview" section.
3. THE Sidebar_Webview SHALL display a before-and-after token comparison showing the original total token count and the Optimized_Context token count.

### Requirement 12: Pipeline Orchestration

**User Story:** As a developer, I want the full context processing pipeline to execute in sequence when I trigger the command, so that I get results in a single action.

#### Acceptance Criteria

1. WHEN the Analyze_Context_Command is triggered, THE Extension_Host SHALL execute the pipeline stages in the following order: Context Collection, Chunking, Token Estimation, Scoring, Classification, Memory Block Generation, Optimized Context Assembly.
2. WHEN each pipeline stage completes, THE Extension_Host SHALL pass the output of that stage as input to the next stage.
3. IF any pipeline stage fails, THEN THE Extension_Host SHALL halt the pipeline and display an error notification identifying the failed stage and the error message.
4. WHEN the pipeline completes, THE Extension_Host SHALL send the complete results (context sources, token counts, classification results, Memory_Block, and Optimized_Context) to the Sidebar_Webview for display.

### Requirement 13: Context Chunk Serialization (Round-Trip)

**User Story:** As a developer, I want context chunks to be serializable and deserializable, so that they can be stored, transmitted, and reconstructed without data loss.

#### Acceptance Criteria

1. THE Extension_Host SHALL serialize each Context_Chunk to a JSON string representation.
2. THE Extension_Host SHALL deserialize a JSON string representation back into a Context_Chunk object.
3. FOR ALL valid Context_Chunk objects, serializing then deserializing SHALL produce an object equivalent to the original Context_Chunk (round-trip property).

### Requirement 14: Memory Block Serialization (Round-Trip)

**User Story:** As a developer, I want memory blocks to be serializable and deserializable, so that they can be persisted and restored without data loss.

#### Acceptance Criteria

1. THE Extension_Host SHALL serialize each Memory_Block to a JSON string representation.
2. THE Extension_Host SHALL deserialize a JSON string representation back into a Memory_Block object.
3. FOR ALL valid Memory_Block objects, serializing then deserializing SHALL produce an object equivalent to the original Memory_Block (round-trip property).

### Requirement 15: No External AI Dependency for MVP

**User Story:** As a developer, I want ContextLens to function without requiring external AI API calls, so that I can use it offline and without API keys.

#### Acceptance Criteria

1. THE Extension_Host SHALL perform all context processing (collection, chunking, token estimation, scoring, classification, memory extraction, and assembly) without making external network requests.
2. THE Token_Estimator SHALL use a local, lightweight tokenization algorithm that does not depend on an external service.
3. THE Scoring_Engine SHALL use rule-based heuristics that do not depend on an external AI model.
