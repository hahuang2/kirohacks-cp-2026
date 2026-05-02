# ContextLens — Design Document

## Overview

### Problem Statement

Modern AI coding assistants (Copilot, Kiro, Cursor) assemble context from the developer's workspace and send it to LLMs for code generation, completion, and chat. As context windows grow (128K+ tokens), the assembled context becomes increasingly large, opaque, and inefficient:

- **No visibility**: Developers cannot see what context is being sent, how many tokens each source consumes, or why certain files are included.
- **No control**: There is no mechanism to prioritize, compress, or exclude context sources before they reach the LLM.
- **Token waste**: Irrelevant open files, stale code, and verbose boilerplate consume tokens that could be used for more relevant context.
- **Cost and latency**: Larger contexts increase API costs and response latency without proportional quality improvement.

ContextLens addresses this gap by providing a transparent, local context inspection and optimization pipeline. It collects context from the workspace, chunks it, estimates token usage, scores each chunk for relevance, classifies chunks into keep/compress/drop categories, generates structured memory blocks from older context, and assembles an optimized context preview — all visible in a sidebar UI.

### Goals

- **Visualize context sources and token usage**: Show developers exactly what context is collected and how many tokens each source consumes.
- **Reduce token usage through intelligent selection**: Score and classify context chunks to keep only the most relevant content.
- **Preserve important coding details**: Generate structured memory blocks that retain key information (task, stack, constraints, known issues) from compressed/dropped context.
- **Provide a clear optimized context preview**: Assemble and display the final optimized context with before/after token comparisons.
- **Work offline without external dependencies**: All processing runs locally using rule-based heuristics and lightweight tokenization.

### Non-Goals

- **Not replacing Copilot/Kiro**: ContextLens is a context inspection tool, not an AI assistant.
- **Not building a full AI assistant**: No code generation, completion, or chat functionality.
- **Not requiring deep integration with proprietary APIs**: The MVP operates entirely locally without external network calls.
- **Not providing real-time streaming context updates**: The MVP uses a command-triggered pipeline, not continuous monitoring.

## Architecture

### System Architecture

ContextLens follows a two-layer architecture with a clear separation between the Extension Host (backend processing) and the Sidebar Webview (frontend display), communicating via VS Code's webview messaging API.

```
┌─────────────────────────────────────────────────────────────────┐
│                        VS Code Extension                        │
│                                                                 │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │                   Extension Host (Backend)                │  │
│  │                                                           │  │
│  │  ┌─────────────┐   ┌─────────────┐   ┌───────────────┐   │  │
│  │  │  Context     │──▶│  Chunking   │──▶│    Token      │   │  │
│  │  │  Collector   │   │  Engine     │   │    Estimator  │   │  │
│  │  └─────────────┘   └─────────────┘   └──────┬────────┘   │  │
│  │                                              │            │  │
│  │                                              ▼            │  │
│  │  ┌─────────────┐   ┌─────────────┐   ┌───────────────┐   │  │
│  │  │  Optimized   │◀──│  Memory     │◀──│   Scoring     │   │  │
│  │  │  Context     │   │  Block Gen  │   │   Engine      │   │  │
│  │  │  Assembler   │   │             │   │      +        │   │  │
│  │  └──────┬──────┘   └─────────────┘   │  Classifier   │   │  │
│  │         │                             └───────────────┘   │  │
│  │         │                                                 │  │
│  └─────────┼─────────────────────────────────────────────────┘  │
│            │  postMessage (JSON)                                 │
│            ▼                                                    │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │               Sidebar Webview (Frontend)                  │  │
│  │                                                           │  │
│  │  ┌──────────────┐  ┌──────────────┐  ┌───────────────┐   │  │
│  │  │  Context      │  │  Token       │  │ Optimization  │   │  │
│  │  │  Sources      │  │  Breakdown   │  │ Results       │   │  │
│  │  │  Panel        │  │  Panel       │  │ Panel         │   │  │
│  │  └──────────────┘  └──────────────┘  └───────────────┘   │  │
│  │  ┌──────────────────────────────────────────────────────┐ │  │
│  │  │           Final Context Preview Panel                │ │  │
│  │  └──────────────────────────────────────────────────────┘ │  │
│  └───────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
```

### Layer Responsibilities

**Extension Host (Backend)**:
- Registers the `Analyze Context` command
- Collects context from open editors, active file, and text selections
- Chunks context sources respecting logical boundaries
- Estimates token counts using a local tokenizer
- Scores chunks for relevance using keyword overlap, recency, and source priority
- Classifies chunks into keep/compress/drop categories
- Generates structured memory blocks from compressed/dropped chunks
- Assembles the optimized context
- Sends results to the Sidebar Webview via `postMessage`

**Sidebar Webview (Frontend)**:
- Renders four display sections: Context Sources, Token Breakdown, Optimization Results, Final Context Preview
- Receives pipeline results via message listener
- Displays context sources with labels, file paths, and token counts
- Shows token distribution with visual indicators
- Displays classification badges (green/yellow/red) and relevance scores
- Renders the optimized context preview with before/after token comparison

**Optional AI Layer (Future)**:
- Advanced compression using LLM-based summarization
- Intelligent memory extraction beyond rule-based heuristics
- Semantic similarity scoring to replace keyword overlap
- Not part of the MVP scope

## Components and Interfaces

### Extension Host Components

#### 1. ContextCollector

Responsible for gathering raw context data from the VS Code workspace.

```typescript
interface ContextSource {
  label: "selection" | "active_file" | "open_file";
  filePath: string;
  content: string;
  lastEdited: number; // Unix timestamp
}

interface ContextCollector {
  collect(): ContextSource[];
}
```

**Behavior**:
- Reads all open editor documents via `vscode.workspace.textDocuments` and `vscode.window.visibleTextEditors`
- Checks for active text selection via `vscode.window.activeTextEditor.selection`
- Assigns labels based on source type
- Returns an empty array and shows a notification if no sources are available

#### 2. ChunkingEngine

Splits context sources into manageable chunks respecting logical boundaries.

```typescript
interface ContextChunk {
  id: string;
  sourceLabel: "selection" | "active_file" | "open_file";
  filePath: string;
  content: string;
  startLine: number;
  endLine: number;
  tokenCount: number; // populated after token estimation
  relevanceScore: number; // populated after scoring
  classification: ClassificationLabel | null; // populated after classification
}

type ClassificationLabel = "keep" | "compress" | "drop";

interface ChunkingConfig {
  maxChunkTokens: number; // default: 500
}

interface ChunkingEngine {
  chunk(sources: ContextSource[], config: ChunkingConfig): ContextChunk[];
}
```

**Behavior**:
- Splits on function/class boundaries, blank lines, or paragraph breaks
- If a source is smaller than `maxChunkTokens`, produces exactly one chunk
- Each chunk retains its source label and file path

#### 3. TokenEstimator

Approximates token counts locally without external API calls.

```typescript
interface TokenEstimator {
  estimate(text: string): number;
  estimateChunks(chunks: ContextChunk[]): ContextChunk[]; // returns chunks with tokenCount populated
  totalTokens(chunks: ContextChunk[]): number;
}
```

**Behavior**:
- Uses a lightweight heuristic: split on whitespace and punctuation boundaries, count subword units
- Targets within 10% accuracy of actual tokenizer output for English and code
- Operates entirely locally

#### 4. ScoringEngine

Assigns relevance scores to each chunk based on multiple factors.

```typescript
interface ScoringConfig {
  keywordWeight: number;   // default: 0.4
  recencyWeight: number;   // default: 0.3
  priorityWeight: number;  // default: 0.3
}

interface ScoringEngine {
  score(chunks: ContextChunk[], activeFileContent: string, config: ScoringConfig): ContextChunk[];
}
```

**Behavior**:
- **Keyword overlap**: Computes Jaccard similarity between chunk tokens and active file tokens
- **Recency**: Normalizes file edit timestamps to a 0–1 scale (most recent = 1.0)
- **Source priority**: Maps labels to weights — selection: 1.0, active_file: 0.8, open_file: 0.3
- Final score = weighted sum of the three factors, clamped to [0.0, 1.0]
- Deterministic: identical inputs always produce identical scores

#### 5. Classifier

Assigns keep/compress/drop labels based on score thresholds.

```typescript
interface ClassificationConfig {
  keepThreshold: number;  // default: 0.7
  dropThreshold: number;  // default: 0.3
}

interface Classifier {
  classify(chunks: ContextChunk[], config: ClassificationConfig): ContextChunk[];
}
```

**Behavior**:
- score >= keepThreshold → "keep"
- score <= dropThreshold → "drop"
- otherwise → "compress"
- If keepThreshold <= dropThreshold, logs a configuration error and applies defaults (0.7 / 0.3)

#### 6. MemoryBlockGenerator

Generates structured memory blocks from compressed/dropped chunks.

```typescript
interface MemoryBlock {
  task: string;
  stack: string;
  constraints: string[];
  known_issues: string[];
}

interface MemoryBlockGenerator {
  generate(chunks: ContextChunk[]): MemoryBlock;
}
```

**Behavior**:
- Receives chunks classified as "compress" or "drop"
- Extracts the "task" from the highest-scoring chunk's content
- Identifies technology keywords for the "stack" field
- Extracts constraint and issue patterns from chunk content
- Returns empty strings/arrays for fields where no meaningful data is found

#### 7. OptimizedContextAssembler

Combines kept chunks and the memory block into the final output.

```typescript
interface OptimizedContext {
  memoryBlock: MemoryBlock;
  keptChunks: ContextChunk[];
  totalTokens: number;
  originalTotalTokens: number;
  reductionPercentage: number;
}

interface OptimizedContextAssembler {
  assemble(
    keptChunks: ContextChunk[],
    memoryBlock: MemoryBlock,
    originalTotalTokens: number
  ): OptimizedContext;
}
```

**Behavior**:
- Orders kept chunks by relevance score descending
- Places the memory block at the beginning
- Computes total token count of the optimized output
- Computes reduction percentage: `(original - optimized) / original * 100`

#### 8. PipelineOrchestrator

Executes the full pipeline in sequence and handles errors.

```typescript
interface PipelineResult {
  sources: ContextSource[];
  chunks: ContextChunk[];
  memoryBlock: MemoryBlock;
  optimizedContext: OptimizedContext;
}

interface PipelineOrchestrator {
  execute(): Promise<PipelineResult>;
}
```

**Behavior**:
- Executes stages in order: Collect → Chunk → Estimate → Score → Classify → Generate Memory → Assemble
- Passes each stage's output to the next
- On failure, halts and displays an error notification with the failed stage name and error message
- On success, sends the full `PipelineResult` to the Sidebar Webview

### Sidebar Webview Components

#### 9. SidebarWebviewProvider

Manages the webview lifecycle and message passing.

```typescript
interface WebviewMessage {
  type: "pipelineResult";
  payload: PipelineResult;
}

// Implements vscode.WebviewViewProvider
interface SidebarWebviewProvider {
  resolveWebviewView(webviewView: vscode.WebviewView): void;
  postResult(result: PipelineResult): void;
}
```

#### 10. UI Panels

The webview renders four sections:

1. **Context Sources Panel**: Lists each source with label, file path, and token count. Uses distinct icons for selection/active_file/open_file.
2. **Token Breakdown Panel**: Shows total tokens, per-source token counts (absolute + percentage), and a proportional bar chart.
3. **Optimization Results Panel**: Lists each chunk with classification badge (green/yellow/red), relevance score, and summary counts per category.
4. **Final Context Preview Panel**: Displays the full optimized context text, token count, reduction percentage, and before/after comparison.

### Serialization Interfaces

```typescript
interface ChunkSerializer {
  serialize(chunk: ContextChunk): string;
  deserialize(json: string): ContextChunk;
}

interface MemoryBlockSerializer {
  serialize(block: MemoryBlock): string;
  deserialize(json: string): MemoryBlock;
}
```

Both serializers use `JSON.stringify` / `JSON.parse` with validation to ensure round-trip fidelity.

## Data Flow

The context processing pipeline executes as a linear sequence of stages:

```
User triggers "Analyze Context" command
        │
        ▼
┌─────────────────┐
│ 1. Context       │  Reads open editors, active file, selection
│    Collection    │  Produces: ContextSource[]
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ 2. Chunking      │  Splits sources at logical boundaries
│                  │  Produces: ContextChunk[] (tokenCount = 0)
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ 3. Token         │  Estimates token count per chunk
│    Estimation    │  Produces: ContextChunk[] (tokenCount populated)
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ 4. Scoring       │  Computes relevance score per chunk
│                  │  Produces: ContextChunk[] (relevanceScore populated)
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ 5. Classification│  Assigns keep/compress/drop labels
│                  │  Produces: ContextChunk[] (classification populated)
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ 6. Memory Block  │  Generates structured summary from compress/drop chunks
│    Generation    │  Produces: MemoryBlock
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ 7. Optimized     │  Combines kept chunks + memory block
│    Context       │  Produces: OptimizedContext
│    Assembly      │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ 8. Webview       │  Sends PipelineResult to sidebar
│    Display       │  Renders all four UI panels
└─────────────────┘
```

### Step-by-Step Data Flow

1. **User triggers command**: The developer runs the "Analyze Context" command from the command palette or a keybinding.
2. **Context Collection**: The `ContextCollector` reads all open text documents, identifies the active editor and any text selection, and produces an array of `ContextSource` objects with labels.
3. **Chunking**: The `ChunkingEngine` splits each `ContextSource` into `ContextChunk` objects, respecting function/class boundaries and the configured max token size.
4. **Token Estimation**: The `TokenEstimator` computes an approximate token count for each chunk and populates the `tokenCount` field.
5. **Scoring**: The `ScoringEngine` computes a relevance score for each chunk using keyword overlap with the active file, recency of the source file, and source priority. Scores are written to the `relevanceScore` field.
6. **Classification**: The `Classifier` assigns a `ClassificationLabel` to each chunk based on configurable thresholds.
7. **Memory Block Generation**: The `MemoryBlockGenerator` receives compress/drop chunks and extracts structured information into a `MemoryBlock`.
8. **Optimized Context Assembly**: The `OptimizedContextAssembler` combines kept chunks (sorted by score descending) with the memory block, computes the optimized token count, and calculates the reduction percentage.
9. **Webview Display**: The `PipelineOrchestrator` sends the complete `PipelineResult` to the `SidebarWebviewProvider` via `postMessage`, which renders all four UI panels.

## Context Processing Pipeline

### Stage 1: Context Collection

**Input**: VS Code workspace state (open editors, active editor, selection)
**Output**: `ContextSource[]`

- Iterates over `vscode.workspace.textDocuments` to find open files
- Checks `vscode.window.activeTextEditor` for the active file and selection
- Assigns labels: `"selection"` for selected text, `"active_file"` for the active editor's full content, `"open_file"` for all other open files
- If no sources are found, shows a VS Code information notification and returns an empty array

### Stage 2: Chunking

**Input**: `ContextSource[]`, `ChunkingConfig`
**Output**: `ContextChunk[]`

- For each source, attempts to split at logical boundaries:
  - **Code files**: Split at function definitions, class definitions, or blank line separators
  - **Text files**: Split at paragraph breaks (double newlines)
- If a logical segment exceeds `maxChunkTokens`, falls back to splitting at line boundaries
- If the entire source is smaller than `maxChunkTokens`, produces exactly one chunk
- Each chunk gets a unique ID (e.g., `{filePath}:{startLine}-{endLine}`)

### Stage 3: Token Estimation

**Input**: `ContextChunk[]`
**Output**: `ContextChunk[]` with `tokenCount` populated

- Uses a local heuristic tokenizer:
  - Split text on whitespace and punctuation
  - Count resulting tokens
  - Apply a multiplier (approximately 1.3x) to account for subword tokenization
- Targets within 10% accuracy for English prose and common programming languages
- No external API calls

### Stage 4: Scoring

**Input**: `ContextChunk[]`, active file content, `ScoringConfig`
**Output**: `ContextChunk[]` with `relevanceScore` populated

- **Keyword overlap (default weight 0.4)**: Extract unique tokens from the chunk and the active file. Compute Jaccard similarity: `|intersection| / |union|`.
- **Recency (default weight 0.3)**: Normalize `lastEdited` timestamps across all chunks to [0, 1], where the most recently edited source gets 1.0.
- **Source priority (default weight 0.3)**: Map source labels to fixed weights — `selection`: 1.0, `active_file`: 0.8, `open_file`: 0.3.
- **Final score**: `keywordWeight * keywordScore + recencyWeight * recencyScore + priorityWeight * priorityScore`, clamped to [0.0, 1.0].

### Stage 5: Classification

**Input**: `ContextChunk[]` with scores, `ClassificationConfig`
**Output**: `ContextChunk[]` with `classification` populated

- Apply threshold rules:
  - `relevanceScore >= keepThreshold` → `"keep"`
  - `relevanceScore <= dropThreshold` → `"drop"`
  - Otherwise → `"compress"`
- Validate thresholds: if `keepThreshold <= dropThreshold`, log error and use defaults (0.7 / 0.3)

### Stage 6: Memory Block Generation

**Input**: Chunks classified as `"compress"` or `"drop"`
**Output**: `MemoryBlock`

- **task**: Extract from the highest-scoring chunk among the input chunks. Use the first sentence or a summary of the chunk content.
- **stack**: Scan chunk content for technology keywords (language names, framework names, library names).
- **constraints**: Identify constraint patterns (e.g., lines containing "must", "should not", "limit", "require").
- **known_issues**: Identify issue patterns (e.g., lines containing "bug", "issue", "TODO", "FIXME", "HACK").
- Fields default to empty string or empty array if no meaningful data is found.

### Stage 7: Optimized Context Assembly

**Input**: Kept chunks, `MemoryBlock`, original total token count
**Output**: `OptimizedContext`

- Sort kept chunks by `relevanceScore` descending
- Place the memory block at the beginning of the output
- Compute total tokens of the optimized context (memory block tokens + kept chunk tokens)
- Compute reduction percentage: `((originalTotal - optimizedTotal) / originalTotal) * 100`

## Data Models

### Core Data Types

```typescript
// Source labels
type SourceLabel = "selection" | "active_file" | "open_file";

// Classification labels
type ClassificationLabel = "keep" | "compress" | "drop";

// Context source collected from the workspace
interface ContextSource {
  label: SourceLabel;
  filePath: string;
  content: string;
  lastEdited: number; // Unix timestamp in milliseconds
}

// A chunk produced from splitting a context source
interface ContextChunk {
  id: string;
  sourceLabel: SourceLabel;
  filePath: string;
  content: string;
  startLine: number;
  endLine: number;
  tokenCount: number;
  relevanceScore: number;
  classification: ClassificationLabel | null;
}

// Structured memory block summarizing older context
interface MemoryBlock {
  task: string;
  stack: string;
  constraints: string[];
  known_issues: string[];
}

// The final optimized context output
interface OptimizedContext {
  memoryBlock: MemoryBlock;
  keptChunks: ContextChunk[];
  totalTokens: number;
  originalTotalTokens: number;
  reductionPercentage: number;
}

// Full pipeline result sent to the webview
interface PipelineResult {
  sources: ContextSource[];
  chunks: ContextChunk[];
  memoryBlock: MemoryBlock;
  optimizedContext: OptimizedContext;
}
```

### Configuration Types

```typescript
interface ChunkingConfig {
  maxChunkTokens: number; // default: 500
}

interface ScoringConfig {
  keywordWeight: number;   // default: 0.4
  recencyWeight: number;   // default: 0.3
  priorityWeight: number;  // default: 0.3
}

interface ClassificationConfig {
  keepThreshold: number;  // default: 0.7
  dropThreshold: number;  // default: 0.3
}

interface PipelineConfig {
  chunking: ChunkingConfig;
  scoring: ScoringConfig;
  classification: ClassificationConfig;
}
```

### Memory Block JSON Example

```json
{
  "task": "Implement user authentication flow with OAuth2",
  "stack": "TypeScript, React, Express, PostgreSQL",
  "constraints": [
    "Must support Google and GitHub OAuth providers",
    "Session tokens must expire after 24 hours",
    "No external state management library"
  ],
  "known_issues": [
    "FIXME: Token refresh logic not handling network errors",
    "TODO: Add rate limiting to auth endpoints"
  ]
}
```


## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Chunking produces valid chunks

*For any* valid `ContextSource` and any valid `ChunkingConfig`, the `ChunkingEngine` SHALL produce at least one `ContextChunk` per source, every chunk SHALL have a `tokenCount` not exceeding `maxChunkTokens`, and every chunk SHALL retain the `sourceLabel` and `filePath` of its originating `ContextSource`.

**Validates: Requirements 2.1, 2.2, 2.4**

### Property 2: Small sources produce exactly one chunk

*For any* `ContextSource` whose content has fewer tokens than `maxChunkTokens`, the `ChunkingEngine` SHALL produce exactly one `ContextChunk` for that source.

**Validates: Requirements 2.5**

### Property 3: Token estimation consistency

*For any* non-empty set of `ContextChunk` objects, the `TokenEstimator` SHALL assign a `tokenCount` greater than zero to each chunk, and the total token count SHALL equal the sum of all individual chunk `tokenCount` values.

**Validates: Requirements 3.1, 3.2**

### Property 4: Scores bounded in valid range

*For any* set of `ContextChunk` objects and any valid `ScoringConfig`, the `ScoringEngine` SHALL assign a `relevanceScore` between 0.0 and 1.0 (inclusive) to every chunk.

**Validates: Requirements 4.1**

### Property 5: Keyword overlap increases score

*For any* two `ContextChunk` objects that are identical except for their content, where one chunk has strictly greater keyword overlap with the active file content than the other, and both have the same recency and source priority, the chunk with greater keyword overlap SHALL receive a higher or equal `relevanceScore`.

**Validates: Requirements 4.2**

### Property 6: Recency increases score

*For any* two `ContextChunk` objects that are identical except for their `lastEdited` timestamp, where one chunk has a more recent timestamp than the other, and both have the same content and source label, the more recently edited chunk SHALL receive a higher or equal `relevanceScore`.

**Validates: Requirements 4.3**

### Property 7: Source priority ordering

*For any* three `ContextChunk` objects that are identical except for their `sourceLabel`, where one has label `"selection"`, one has label `"active_file"`, and one has label `"open_file"`, and all have the same content and recency, the `"selection"` chunk SHALL have the highest `relevanceScore`, the `"active_file"` chunk SHALL have the next highest, and the `"open_file"` chunk SHALL have the lowest.

**Validates: Requirements 4.4**

### Property 8: Scoring determinism

*For any* set of `ContextChunk` objects, active file content, and `ScoringConfig`, running the `ScoringEngine` twice with identical inputs SHALL produce identical `relevanceScore` values for every chunk.

**Validates: Requirements 4.5**

### Property 9: Classification correctness

*For any* `ContextChunk` with a `relevanceScore` and any valid `ClassificationConfig` (where `keepThreshold > dropThreshold`), the `Classifier` SHALL assign exactly one `ClassificationLabel`: `"keep"` if `relevanceScore >= keepThreshold`, `"drop"` if `relevanceScore <= dropThreshold`, and `"compress"` otherwise.

**Validates: Requirements 5.1, 5.2, 5.3, 5.4**

### Property 10: Memory block structure validity

*For any* set of `ContextChunk` objects (including an empty set), the `MemoryBlockGenerator` SHALL produce a `MemoryBlock` where `task` is a string, `stack` is a string, `constraints` is an array of strings, and `known_issues` is an array of strings — none of which are null or undefined.

**Validates: Requirements 6.2, 6.6**

### Property 11: Optimized context assembly correctness

*For any* set of classified `ContextChunk` objects and a `MemoryBlock`, the `OptimizedContextAssembler` SHALL produce an `OptimizedContext` where `keptChunks` contains exactly the chunks classified as `"keep"`, ordered by `relevanceScore` in descending order.

**Validates: Requirements 7.1, 7.2**

### Property 12: Optimized context metrics correctness

*For any* `OptimizedContext` with a known `originalTotalTokens`, the `totalTokens` SHALL equal the sum of the memory block token count and all kept chunk token counts, and the `reductionPercentage` SHALL equal `((originalTotalTokens - totalTokens) / originalTotalTokens) * 100`.

**Validates: Requirements 7.4, 7.5**

### Property 13: ContextChunk serialization round-trip

*For any* valid `ContextChunk` object, serializing it to JSON and then deserializing the JSON back SHALL produce an object equivalent to the original `ContextChunk`.

**Validates: Requirements 13.1, 13.2, 13.3**

### Property 14: MemoryBlock serialization round-trip

*For any* valid `MemoryBlock` object, serializing it to JSON and then deserializing the JSON back SHALL produce an object equivalent to the original `MemoryBlock`.

**Validates: Requirements 14.1, 14.2, 14.3**

## Error Handling

### Pipeline Error Handling

| Error Scenario | Handling Strategy | User Feedback |
|---|---|---|
| No open editors or selection | Return empty sources, skip pipeline | VS Code information notification: "No context sources available" |
| Chunking failure (e.g., malformed content) | Halt pipeline at chunking stage | Error notification: "Context chunking failed: {error message}" |
| Token estimation failure | Halt pipeline at estimation stage | Error notification: "Token estimation failed: {error message}" |
| Scoring failure | Halt pipeline at scoring stage | Error notification: "Scoring failed: {error message}" |
| Invalid classification config (keepThreshold <= dropThreshold) | Log warning, apply default thresholds (0.7 / 0.3), continue pipeline | Warning notification: "Invalid thresholds, using defaults" |
| Memory block generation failure | Halt pipeline at memory block stage | Error notification: "Memory block generation failed: {error message}" |
| Assembly failure | Halt pipeline at assembly stage | Error notification: "Context assembly failed: {error message}" |
| Webview not available | Log error, pipeline results are lost | Error notification: "Sidebar not available. Open the ContextLens sidebar and try again." |

### Error Design Principles

- **Fail fast**: Each pipeline stage validates its inputs. If a stage receives invalid input, it throws a descriptive error immediately.
- **Stage identification**: Every error includes the name of the failed stage so the developer knows where the pipeline broke.
- **Graceful degradation for config**: Invalid classification thresholds fall back to defaults rather than halting the pipeline, since this is a recoverable configuration issue.
- **No silent failures**: Every error path produces a visible notification to the user.

### Serialization Error Handling

- `ChunkSerializer.deserialize` throws a descriptive error if the JSON is malformed or missing required fields.
- `MemoryBlockSerializer.deserialize` throws a descriptive error if the JSON is malformed or missing required fields.
- Both serializers validate field types during deserialization (e.g., `constraints` must be an array of strings).

## Testing Strategy

### Testing Approach

ContextLens uses a dual testing approach combining unit tests and property-based tests for comprehensive coverage.

**Property-Based Testing Library**: [fast-check](https://github.com/dubzzz/fast-check) — the standard PBT library for TypeScript/JavaScript.

### Property-Based Tests

Each correctness property from the design document is implemented as a property-based test with a minimum of 100 iterations. Property tests validate universal invariants across randomly generated inputs.

| Property | Test Description | Min Iterations |
|---|---|---|
| Property 1: Chunking produces valid chunks | Generate random ContextSource content and ChunkingConfig, verify chunk count >= 1, token size <= max, and metadata preserved | 100 |
| Property 2: Small sources produce exactly one chunk | Generate random content smaller than maxChunkTokens, verify exactly one chunk | 100 |
| Property 3: Token estimation consistency | Generate random text chunks, verify tokenCount > 0 and total = sum of individuals | 100 |
| Property 4: Scores bounded in valid range | Generate random chunks and ScoringConfig, verify all scores in [0.0, 1.0] | 100 |
| Property 5: Keyword overlap increases score | Generate chunk pairs with controlled keyword overlap, verify higher overlap → higher score | 100 |
| Property 6: Recency increases score | Generate chunk pairs with different timestamps, verify more recent → higher score | 100 |
| Property 7: Source priority ordering | Generate identical chunks with different labels, verify selection > active_file > open_file | 100 |
| Property 8: Scoring determinism | Generate random inputs, run scorer twice, verify identical outputs | 100 |
| Property 9: Classification correctness | Generate random scores and valid thresholds, verify classification matches rules | 100 |
| Property 10: Memory block structure validity | Generate random chunks (including empty sets), verify output structure and types | 100 |
| Property 11: Optimized context assembly | Generate random classified chunks, verify kept chunks present and sorted descending | 100 |
| Property 12: Optimized context metrics | Generate random token counts, verify totalTokens and reductionPercentage formulas | 100 |
| Property 13: ContextChunk round-trip | Generate random valid ContextChunk objects, verify serialize → deserialize = original | 100 |
| Property 14: MemoryBlock round-trip | Generate random valid MemoryBlock objects, verify serialize → deserialize = original | 100 |

**Tag format**: Each property test includes a comment: `// Feature: context-lens, Property {N}: {title}`

### Unit Tests (Example-Based)

Unit tests cover specific scenarios, edge cases, integration points, and UI rendering behavior.

**Context Collection**:
- Selection exists → source with label "selection"
- Active editor → source with label "active_file"
- Other open files → sources with label "open_file"
- No open files → notification shown, empty result

**Chunking**:
- Code with function boundaries splits at function definitions
- Code with class boundaries splits at class definitions
- Text with paragraph breaks splits at double newlines

**Token Estimation**:
- Known English text produces estimate within 10% of reference
- Known code text produces estimate within 10% of reference

**Scoring**:
- Known inputs produce expected scores (regression tests)

**Classification**:
- Invalid thresholds (keepThreshold <= dropThreshold) → defaults applied, error logged

**Memory Block Generation**:
- Chunks with known patterns → expected task, stack, constraints, known_issues
- Empty chunk set → empty/default memory block fields

**Pipeline Orchestration**:
- Stages execute in correct order (mocked stages)
- Stage failure halts pipeline and shows error notification
- Successful pipeline sends results to webview

**UI Rendering**:
- Context Sources panel renders all sources with labels, paths, and token counts
- Token Breakdown panel shows totals, per-source counts, and percentages
- Optimization Results panel shows classification badges and scores
- Final Context Preview panel shows optimized text and before/after comparison

### Integration Tests

- Full pipeline execution with realistic workspace data (mocked VS Code API)
- Webview receives and renders complete pipeline results
- End-to-end command trigger → sidebar display

### Technology Stack

| Component | Technology |
|---|---|
| Language | TypeScript |
| Runtime | VS Code Extension Host + Webview |
| Extension API | VS Code Extension API (`vscode` module) |
| Frontend | HTML/CSS/JS in VS Code Webview (no framework for MVP) |
| Token Estimation | Local heuristic algorithm (no external dependency) |
| Scoring | Rule-based heuristics (Jaccard similarity, timestamp normalization) |
| Serialization | Native `JSON.stringify` / `JSON.parse` with validation |
| Test Framework | Vitest (or Mocha, the VS Code default) |
| Property Testing | fast-check |
| Build | esbuild (standard for VS Code extensions) |
| Package | vsce (VS Code Extension packaging) |

### MVP Scope

The MVP delivers the core context inspection and optimization pipeline:

1. **Context Collection** from open editors, active file, and text selection
2. **Chunking** with logical boundary detection
3. **Token Estimation** using a local heuristic
4. **Scoring** using keyword overlap, recency, and source priority
5. **Classification** into keep/compress/drop categories
6. **Memory Block Generation** from compressed/dropped chunks
7. **Optimized Context Assembly** with token reduction metrics
8. **Sidebar UI** with four display panels
9. **Serialization** with round-trip fidelity for chunks and memory blocks
10. **Fully offline** — no external API calls

### Future Improvements

- **LLM-based compression**: Use an optional AI model to produce higher-quality summaries for "compress" chunks
- **Semantic similarity scoring**: Replace keyword overlap with embedding-based similarity
- **Persistent memory**: Save memory blocks across sessions for long-running projects
- **Custom scoring rules**: Let developers configure scoring weights and classification thresholds via settings
- **Real-time context monitoring**: Continuously update the sidebar as files are edited (instead of command-triggered)
- **Context export**: Copy or export the optimized context for use in external tools
- **Multi-model token estimation**: Support different tokenizer profiles (GPT-4, Claude, etc.)

### Demo Plan

1. **Setup**: Open a VS Code workspace with 5-8 files of varying relevance (active file with a function, related utility files, unrelated config files)
2. **Trigger**: Run the "Analyze Context" command from the command palette
3. **Show Context Sources**: Point out the sidebar listing all sources with labels and token counts
4. **Show Token Breakdown**: Highlight the total token count and per-source distribution bar chart
5. **Show Optimization Results**: Walk through the keep/compress/drop decisions with colored badges and scores
6. **Show Memory Block**: Expand the memory block JSON showing extracted task, stack, constraints, and known issues
7. **Show Final Preview**: Display the optimized context with the before/after token comparison and reduction percentage
8. **Key takeaway**: "ContextLens reduced context from X tokens to Y tokens (Z% reduction) while preserving the most relevant code and summarizing the rest into a structured memory block"
