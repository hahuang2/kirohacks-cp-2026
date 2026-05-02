/**
 * Unit tests for PipelineOrchestrator.
 *
 * Tests use dependency injection to provide mock pipeline components,
 * verifying correct stage ordering, error handling, and result assembly.
 *
 * Requirements: 12.1, 12.2, 12.3
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import * as vscode from "vscode";
import {
  PipelineOrchestrator,
  PipelineDependencies,
} from "../components/pipelineOrchestrator";
import {
  ContextSource,
  ContextChunk,
  MemoryBlock,
  OptimizedContext,
} from "../models/types";

// ── Helpers ──────────────────────────────────────────────────────────

/** Build a minimal ContextSource for testing. */
function makeSource(overrides?: Partial<ContextSource>): ContextSource {
  return {
    label: "active_file",
    filePath: "/test/file.ts",
    content: "const x = 1;",
    lastEdited: Date.now(),
    ...overrides,
  };
}

/** Build a minimal ContextChunk for testing. */
function makeChunk(overrides?: Partial<ContextChunk>): ContextChunk {
  return {
    id: "/test/file.ts:1-5",
    sourceLabel: "active_file",
    filePath: "/test/file.ts",
    content: "const x = 1;",
    startLine: 1,
    endLine: 5,
    tokenCount: 0,
    relevanceScore: 0,
    classification: null,
    ...overrides,
  };
}

/** Build a minimal MemoryBlock for testing. */
function makeMemoryBlock(overrides?: Partial<MemoryBlock>): MemoryBlock {
  return {
    task: "test task",
    stack: "TypeScript",
    constraints: [],
    known_issues: [],
    ...overrides,
  };
}

/** Build a minimal OptimizedContext for testing. */
function makeOptimizedContext(
  overrides?: Partial<OptimizedContext>
): OptimizedContext {
  return {
    memoryBlock: makeMemoryBlock(),
    keptChunks: [],
    compressedSnippets: [],
    totalTokens: 10,
    originalTotalTokens: 50,
    reductionPercentage: 80,
    ...overrides,
  };
}

/**
 * Create a full set of mock dependencies that track call order.
 * Each mock records when it was called via the shared `callOrder` array.
 */
function createMockDeps(callOrder: string[]) {
  const sources: ContextSource[] = [
    makeSource({ label: "active_file" }),
    makeSource({ label: "open_file", filePath: "/test/other.ts" }),
  ];

  const rawChunks: ContextChunk[] = [
    makeChunk({ id: "chunk-1" }),
    makeChunk({ id: "chunk-2", filePath: "/test/other.ts", sourceLabel: "open_file" }),
  ];

  const estimatedChunks: ContextChunk[] = rawChunks.map((c) => ({
    ...c,
    tokenCount: 10,
  }));

  const scoredChunks: ContextChunk[] = estimatedChunks.map((c, i) => ({
    ...c,
    relevanceScore: i === 0 ? 0.9 : 0.2,
  }));

  const classifiedChunks: ContextChunk[] = scoredChunks.map((c) => ({
    ...c,
    classification: c.relevanceScore >= 0.7 ? ("keep" as const) : ("drop" as const),
  }));

  const memoryBlock = makeMemoryBlock();
  const optimizedContext = makeOptimizedContext({
    keptChunks: classifiedChunks.filter((c) => c.classification === "keep"),
  });

  const deps: PipelineDependencies = {
    contextCollector: {
      collect: vi.fn(() => {
        callOrder.push("collect");
        return sources;
      }),
    } as any,
    chunkingEngine: {
      chunk: vi.fn(() => {
        callOrder.push("chunk");
        return rawChunks;
      }),
    } as any,
    tokenEstimator: {
      estimateChunks: vi.fn(() => {
        callOrder.push("estimate");
        return estimatedChunks;
      }),
      totalTokens: vi.fn(() => 20),
    } as any,
    scoringEngine: {
      score: vi.fn(() => {
        callOrder.push("score");
        return scoredChunks;
      }),
    } as any,
    classifier: {
      classify: vi.fn(() => {
        callOrder.push("classify");
        return classifiedChunks;
      }),
    } as any,
    memoryBlockGenerator: {
      generate: vi.fn(() => {
        callOrder.push("generate");
        return memoryBlock;
      }),
    } as any,
    optimizedContextAssembler: {
      assemble: vi.fn(() => {
        callOrder.push("assemble");
        return optimizedContext;
      }),
    } as any,
  };

  return {
    deps,
    sources,
    rawChunks,
    estimatedChunks,
    scoredChunks,
    classifiedChunks,
    memoryBlock,
    optimizedContext,
  };
}

// ── Tests ────────────────────────────────────────────────────────────

describe("PipelineOrchestrator", () => {
  beforeEach(() => {
    vscode.window.showErrorMessage = vi.fn();
  });

  describe("stage execution order", () => {
    it("executes all stages in the correct order", async () => {
      const callOrder: string[] = [];
      const { deps } = createMockDeps(callOrder);
      const orchestrator = new PipelineOrchestrator(deps);

      await orchestrator.execute();

      expect(callOrder).toEqual([
        "collect",
        "chunk",
        "estimate",
        "score",
        "classify",
        "generate",
        "assemble",
      ]);
    });

    it("passes collect output to chunk stage", async () => {
      const callOrder: string[] = [];
      const { deps, sources } = createMockDeps(callOrder);
      const orchestrator = new PipelineOrchestrator(deps);

      await orchestrator.execute();

      expect(deps.chunkingEngine!.chunk).toHaveBeenCalledWith(
        sources,
        expect.any(Object)
      );
    });

    it("passes chunk output to estimate stage", async () => {
      const callOrder: string[] = [];
      const { deps, rawChunks } = createMockDeps(callOrder);
      const orchestrator = new PipelineOrchestrator(deps);

      await orchestrator.execute();

      expect(deps.tokenEstimator!.estimateChunks).toHaveBeenCalledWith(
        rawChunks
      );
    });

    it("passes estimated chunks to score stage with active file content", async () => {
      const callOrder: string[] = [];
      const { deps, estimatedChunks, sources } = createMockDeps(callOrder);
      const orchestrator = new PipelineOrchestrator(deps);

      await orchestrator.execute();

      const activeContent = sources.find(
        (s) => s.label === "active_file"
      )!.content;
      expect(deps.scoringEngine!.score).toHaveBeenCalledWith(
        estimatedChunks,
        activeContent,
        expect.any(Object),
        sources
      );
    });

    it("passes scored chunks to classify stage", async () => {
      const callOrder: string[] = [];
      const { deps, scoredChunks } = createMockDeps(callOrder);
      const orchestrator = new PipelineOrchestrator(deps);

      await orchestrator.execute();

      expect(deps.classifier!.classify).toHaveBeenCalledWith(
        scoredChunks,
        expect.any(Object)
      );
    });

    it("passes compress/drop chunks to memory block generator", async () => {
      const callOrder: string[] = [];
      const { deps, classifiedChunks } = createMockDeps(callOrder);
      const orchestrator = new PipelineOrchestrator(deps);

      await orchestrator.execute();

      const compressAndDrop = classifiedChunks.filter(
        (c) => c.classification === "compress" || c.classification === "drop"
      );
      expect(deps.memoryBlockGenerator!.generate).toHaveBeenCalledWith(
        compressAndDrop
      );
    });

    it("passes keep chunks and memory block to assembler", async () => {
      const callOrder: string[] = [];
      const { deps, classifiedChunks, memoryBlock } =
        createMockDeps(callOrder);
      const orchestrator = new PipelineOrchestrator(deps);

      await orchestrator.execute();

      const keepChunks = classifiedChunks.filter(
        (c) => c.classification === "keep"
      );
      expect(deps.optimizedContextAssembler!.assemble).toHaveBeenCalledWith(
        keepChunks,
        memoryBlock,
        20, // totalTokens mock return value
        expect.any(Array)
      );
    });
  });

  describe("successful pipeline", () => {
    it("returns a complete PipelineResult", async () => {
      const callOrder: string[] = [];
      const { deps, sources, classifiedChunks, memoryBlock, optimizedContext } =
        createMockDeps(callOrder);
      const orchestrator = new PipelineOrchestrator(deps);

      const result = await orchestrator.execute();

      expect(result).toEqual({
        sources,
        chunks: classifiedChunks,
        memoryBlock,
        optimizedContext,
      });
    });

    it("does not show any error notifications on success", async () => {
      const callOrder: string[] = [];
      const { deps } = createMockDeps(callOrder);
      const orchestrator = new PipelineOrchestrator(deps);

      await orchestrator.execute();

      expect(vscode.window.showErrorMessage).not.toHaveBeenCalled();
    });
  });

  describe("stage failure handling", () => {
    const stageConfigs: Array<{
      stageName: string;
      failingDep: keyof PipelineDependencies;
      method: string;
      errorStageLabel: string;
    }> = [
      {
        stageName: "Collect",
        failingDep: "contextCollector",
        method: "collect",
        errorStageLabel: "Collect",
      },
      {
        stageName: "Chunk",
        failingDep: "chunkingEngine",
        method: "chunk",
        errorStageLabel: "Chunk",
      },
      {
        stageName: "Estimate",
        failingDep: "tokenEstimator",
        method: "estimateChunks",
        errorStageLabel: "Estimate",
      },
      {
        stageName: "Score",
        failingDep: "scoringEngine",
        method: "score",
        errorStageLabel: "Score",
      },
      {
        stageName: "Classify",
        failingDep: "classifier",
        method: "classify",
        errorStageLabel: "Classify",
      },
      {
        stageName: "Generate Memory",
        failingDep: "memoryBlockGenerator",
        method: "generate",
        errorStageLabel: "Generate Memory",
      },
      {
        stageName: "Assemble",
        failingDep: "optimizedContextAssembler",
        method: "assemble",
        errorStageLabel: "Assemble",
      },
    ];

    for (const { stageName, failingDep, method, errorStageLabel } of stageConfigs) {
      it(`halts pipeline and shows error when "${stageName}" stage fails`, async () => {
        const callOrder: string[] = [];
        const { deps } = createMockDeps(callOrder);

        // Make the target stage throw
        const errorMessage = `${stageName} exploded`;
        (deps[failingDep] as any)[method] = vi.fn(() => {
          throw new Error(errorMessage);
        });

        const orchestrator = new PipelineOrchestrator(deps);

        await expect(orchestrator.execute()).rejects.toThrow(errorMessage);

        expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
          expect.stringContaining(`"${errorStageLabel}"`)
        );
        expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
          expect.stringContaining(errorMessage)
        );
      });
    }

    it("does not execute later stages after an early failure", async () => {
      const callOrder: string[] = [];
      const { deps } = createMockDeps(callOrder);

      // Make chunk stage fail
      (deps.chunkingEngine as any).chunk = vi.fn(() => {
        callOrder.push("chunk");
        throw new Error("chunk failed");
      });

      const orchestrator = new PipelineOrchestrator(deps);

      await expect(orchestrator.execute()).rejects.toThrow("chunk failed");

      // Only collect and chunk should have been called
      expect(callOrder).toEqual(["collect", "chunk"]);
    });
  });

  describe("active file content resolution", () => {
    it("uses active_file source content for scoring", async () => {
      const callOrder: string[] = [];
      const { deps } = createMockDeps(callOrder);

      // Override sources to have a specific active file content
      const activeContent = "function specialFunction() {}";
      (deps.contextCollector as any).collect = vi.fn(() => {
        callOrder.push("collect");
        return [
          makeSource({ label: "active_file", content: activeContent }),
          makeSource({ label: "open_file", filePath: "/other.ts" }),
        ];
      });

      const orchestrator = new PipelineOrchestrator(deps);
      await orchestrator.execute();

      expect(deps.scoringEngine!.score).toHaveBeenCalledWith(
        expect.any(Array),
        activeContent,
        expect.any(Object),
        expect.any(Array)
      );
    });

    it("uses empty string when no active_file source exists", async () => {
      const callOrder: string[] = [];
      const { deps } = createMockDeps(callOrder);

      // Override sources to have no active_file
      (deps.contextCollector as any).collect = vi.fn(() => {
        callOrder.push("collect");
        return [
          makeSource({ label: "open_file", filePath: "/a.ts" }),
          makeSource({ label: "open_file", filePath: "/b.ts" }),
        ];
      });

      const orchestrator = new PipelineOrchestrator(deps);
      await orchestrator.execute();

      expect(deps.scoringEngine!.score).toHaveBeenCalledWith(
        expect.any(Array),
        "",
        expect.any(Object),
        expect.any(Array)
      );
    });
  });
});
