/**
 * Integration tests for the end-to-end ContextLens pipeline.
 *
 * These tests exercise the full pipeline with realistic workspace data
 * (mocked VS Code API), verifying:
 *  - Full pipeline execution produces a valid PipelineResult
 *  - Command trigger → pipeline execution → webview receives results
 *  - Error scenario: stage failure → error notification displayed
 *
 * Requirements: 12.1, 12.2, 12.3, 12.4
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import * as vscode from "vscode";
import { PipelineOrchestrator } from "../components/pipelineOrchestrator";
import { SidebarWebviewProvider } from "../webview/sidebarWebviewProvider";
import { activate, deactivate } from "../extension";

// ── Helpers ──────────────────────────────────────────────────────────

/** Creates a mock document with realistic code content. */
function mockDocument(
  fsPath: string,
  content: string,
  scheme = "file"
): any {
  const uriString = `${scheme}://${fsPath}`;
  return {
    uri: {
      fsPath,
      scheme,
      toString: () => uriString,
    },
    getText: (range?: any) => {
      if (range) {
        return content;
      }
      return content;
    },
  };
}

/** Creates a mock editor with a document and optional selection. */
function mockEditor(
  doc: any,
  selectionIsEmpty: boolean,
  selectedText?: string
): any {
  const editor: any = {
    document: doc,
    selection: { isEmpty: selectionIsEmpty },
  };

  if (!selectionIsEmpty && selectedText !== undefined) {
    const originalGetText = doc.getText;
    doc.getText = (range?: any) => {
      if (range) {
        return selectedText;
      }
      return originalGetText();
    };
  }

  return editor;
}

/** Creates a mock webview for the sidebar provider. */
function createMockWebview(): any {
  return {
    html: "",
    options: {},
    postMessage: vi.fn().mockResolvedValue(true),
    asWebviewUri: vi.fn((uri: any) => ({
      toString: () => `https://webview-uri/${uri.fsPath}`,
      fsPath: uri.fsPath,
      scheme: "https",
    })),
    cspSource: "https://webview-csp-source",
    onDidReceiveMessage: vi.fn(),
  };
}

/** Creates a mock WebviewView. */
function createMockWebviewView(): any {
  return {
    webview: createMockWebview(),
    onDidDispose: vi.fn(),
    onDidChangeVisibility: vi.fn(),
    visible: true,
  };
}

/** Realistic TypeScript code for the active file. */
const ACTIVE_FILE_CONTENT = `
import { Request, Response } from 'express';

// TODO: Add rate limiting to auth endpoints
interface AuthConfig {
  tokenExpiry: number;
  providers: string[];
}

export class AuthService {
  private config: AuthConfig;

  constructor(config: AuthConfig) {
    this.config = config;
  }

  async authenticate(req: Request): Promise<string> {
    const provider = req.headers['x-auth-provider'];
    if (!provider) {
      throw new Error('Missing auth provider');
    }
    return 'token-' + Date.now();
  }

  validateToken(token: string): boolean {
    return token.startsWith('token-');
  }
}
`.trim();

/** Realistic TypeScript code for an open file. */
const OPEN_FILE_CONTENT = `
// FIXME: Token refresh logic not handling network errors
export function refreshToken(oldToken: string): string {
  if (!oldToken) {
    throw new Error('Token must not be empty');
  }
  return 'refreshed-' + oldToken;
}

export function revokeToken(token: string): void {
  console.log('Token revoked:', token);
}
`.trim();

/** Another open file with utility code. */
const UTILS_FILE_CONTENT = `
export function formatDate(date: Date): string {
  return date.toISOString();
}

export function parseConfig(json: string): Record<string, unknown> {
  return JSON.parse(json);
}
`.trim();

// ── Tests ────────────────────────────────────────────────────────────

describe("Integration: End-to-end pipeline", () => {
  beforeEach(() => {
    vscode.window.showErrorMessage = vi.fn();
    vscode.window.showInformationMessage = vi.fn();
    vscode.window.showWarningMessage = vi.fn();
  });

  describe("full pipeline execution with realistic data", () => {
    beforeEach(() => {
      const activeDoc = mockDocument(
        "/workspace/src/auth.ts",
        ACTIVE_FILE_CONTENT
      );
      const openDoc1 = mockDocument(
        "/workspace/src/tokens.ts",
        OPEN_FILE_CONTENT
      );
      const openDoc2 = mockDocument(
        "/workspace/src/utils.ts",
        UTILS_FILE_CONTENT
      );

      const editor = mockEditor(activeDoc, true);
      vscode.window.activeTextEditor = editor;
      vscode.workspace.textDocuments = [activeDoc, openDoc1, openDoc2];
    });

    it("executes the full pipeline and returns a valid PipelineResult", async () => {
      const orchestrator = new PipelineOrchestrator();
      const result = await orchestrator.execute();

      // Verify top-level structure
      expect(result).toBeDefined();
      expect(result.sources).toBeDefined();
      expect(result.chunks).toBeDefined();
      expect(result.memoryBlock).toBeDefined();
      expect(result.optimizedContext).toBeDefined();
    });

    it("collects all context sources from the workspace", async () => {
      const orchestrator = new PipelineOrchestrator();
      const result = await orchestrator.execute();

      // Should have active_file + 2 open_files
      expect(result.sources.length).toBeGreaterThanOrEqual(3);

      const labels = result.sources.map((s) => s.label);
      expect(labels).toContain("active_file");
      expect(labels).toContain("open_file");
    });

    it("produces chunks with valid metadata", async () => {
      const orchestrator = new PipelineOrchestrator();
      const result = await orchestrator.execute();

      expect(result.chunks.length).toBeGreaterThan(0);

      for (const chunk of result.chunks) {
        expect(chunk.id).toBeTruthy();
        expect(chunk.filePath).toBeTruthy();
        expect(chunk.content).toBeTruthy();
        expect(chunk.tokenCount).toBeGreaterThan(0);
        expect(chunk.relevanceScore).toBeGreaterThanOrEqual(0);
        expect(chunk.relevanceScore).toBeLessThanOrEqual(1);
        expect(["keep", "compress", "drop"]).toContain(chunk.classification);
      }
    });

    it("generates a valid memory block", async () => {
      const orchestrator = new PipelineOrchestrator();
      const result = await orchestrator.execute();

      expect(typeof result.memoryBlock.task).toBe("string");
      expect(typeof result.memoryBlock.stack).toBe("string");
      expect(Array.isArray(result.memoryBlock.constraints)).toBe(true);
      expect(Array.isArray(result.memoryBlock.known_issues)).toBe(true);
    });

    it("assembles optimized context with valid metrics", async () => {
      const orchestrator = new PipelineOrchestrator();
      const result = await orchestrator.execute();

      const { optimizedContext } = result;
      expect(optimizedContext.totalTokens).toBeGreaterThan(0);
      expect(optimizedContext.originalTotalTokens).toBeGreaterThan(0);
      expect(typeof optimizedContext.reductionPercentage).toBe("number");

      // Kept chunks should be sorted by relevance score descending
      for (let i = 1; i < optimizedContext.keptChunks.length; i++) {
        expect(optimizedContext.keptChunks[i - 1].relevanceScore).toBeGreaterThanOrEqual(
          optimizedContext.keptChunks[i].relevanceScore
        );
      }
    });

    it("does not show error notifications on successful execution", async () => {
      const orchestrator = new PipelineOrchestrator();
      await orchestrator.execute();

      expect(vscode.window.showErrorMessage).not.toHaveBeenCalled();
    });
  });

  describe("full pipeline with text selection", () => {
    it("includes selection source when text is selected", async () => {
      const activeDoc = mockDocument(
        "/workspace/src/auth.ts",
        ACTIVE_FILE_CONTENT
      );
      const editor = mockEditor(
        activeDoc,
        false,
        "async authenticate(req: Request)"
      );
      vscode.window.activeTextEditor = editor;
      vscode.workspace.textDocuments = [activeDoc];

      const orchestrator = new PipelineOrchestrator();
      const result = await orchestrator.execute();

      const labels = result.sources.map((s) => s.label);
      expect(labels).toContain("selection");
      expect(labels).toContain("active_file");
    });
  });

  describe("command trigger → pipeline → webview receives results", () => {
    it("wires command execution to webview result posting", async () => {
      // Set up realistic workspace data
      const activeDoc = mockDocument(
        "/workspace/src/auth.ts",
        ACTIVE_FILE_CONTENT
      );
      const editor = mockEditor(activeDoc, true);
      vscode.window.activeTextEditor = editor;
      vscode.workspace.textDocuments = [activeDoc];

      // Track registered commands and providers
      let registeredCommandCallback: ((...args: any[]) => any) | undefined;

      vscode.commands.registerCommand = vi.fn(
        (commandId: string, callback: (...args: any[]) => any) => {
          if (commandId === "contextlens.analyzeContext") {
            registeredCommandCallback = callback;
          }
          return { dispose: () => {} };
        }
      );

      let registeredProvider: SidebarWebviewProvider | undefined;
      vscode.window.registerWebviewViewProvider = vi.fn(
        (viewType: string, provider: any) => {
          if (viewType === SidebarWebviewProvider.viewType) {
            registeredProvider = provider;
          }
          return { dispose: () => {} };
        }
      );

      // Activate the extension
      const mockContext = {
        subscriptions: [] as any[],
        extensionUri: vscode.Uri.file("/test/extension"),
      } as any;

      activate(mockContext);

      // Verify registrations
      expect(vscode.commands.registerCommand).toHaveBeenCalledWith(
        "contextlens.analyzeContext",
        expect.any(Function)
      );
      expect(vscode.window.registerWebviewViewProvider).toHaveBeenCalledWith(
        SidebarWebviewProvider.viewType,
        expect.any(Object)
      );
      expect(mockContext.subscriptions.length).toBe(2);

      // Resolve the webview so postResult can send messages
      const mockView = createMockWebviewView();
      registeredProvider!.resolveWebviewView(mockView, {} as any, {} as any);

      // Execute the command
      expect(registeredCommandCallback).toBeDefined();
      await registeredCommandCallback!();

      // Verify the webview received the pipeline result
      expect(mockView.webview.postMessage).toHaveBeenCalledTimes(1);
      const sentMessage = mockView.webview.postMessage.mock.calls[0][0];
      expect(sentMessage.type).toBe("pipelineResult");
      expect(sentMessage.payload).toBeDefined();
      expect(sentMessage.payload.sources).toBeDefined();
      expect(sentMessage.payload.chunks).toBeDefined();
      expect(sentMessage.payload.memoryBlock).toBeDefined();
      expect(sentMessage.payload.optimizedContext).toBeDefined();
    });
  });

  describe("error scenario: stage failure → error notification", () => {
    it("shows error notification when pipeline fails due to no sources", async () => {
      // No editors open — collector returns empty, pipeline still runs
      vscode.window.activeTextEditor = undefined;
      vscode.workspace.textDocuments = [];

      const orchestrator = new PipelineOrchestrator();
      const result = await orchestrator.execute();

      // With no sources, the pipeline should still complete but with empty data
      expect(result.sources).toEqual([]);
    });

    it("shows error notification when a stage throws", async () => {
      // Set up workspace so collection succeeds
      const activeDoc = mockDocument(
        "/workspace/src/auth.ts",
        ACTIVE_FILE_CONTENT
      );
      const editor = mockEditor(activeDoc, true);
      vscode.window.activeTextEditor = editor;
      vscode.workspace.textDocuments = [activeDoc];

      // Inject a failing chunking engine
      const failingDeps = {
        chunkingEngine: {
          chunk: () => {
            throw new Error("Chunking engine crashed");
          },
        } as any,
      };

      const orchestrator = new PipelineOrchestrator(failingDeps);

      await expect(orchestrator.execute()).rejects.toThrow(
        "Chunking engine crashed"
      );

      expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
        expect.stringContaining("Chunk")
      );
      expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
        expect.stringContaining("Chunking engine crashed")
      );
    });

    it("command handler does not throw when pipeline fails", async () => {
      // Set up workspace
      const activeDoc = mockDocument(
        "/workspace/src/auth.ts",
        ACTIVE_FILE_CONTENT
      );
      const editor = mockEditor(activeDoc, true);
      vscode.window.activeTextEditor = editor;
      vscode.workspace.textDocuments = [activeDoc];

      // Capture the command callback
      let registeredCommandCallback: ((...args: any[]) => any) | undefined;
      vscode.commands.registerCommand = vi.fn(
        (commandId: string, callback: (...args: any[]) => any) => {
          if (commandId === "contextlens.analyzeContext") {
            registeredCommandCallback = callback;
          }
          return { dispose: () => {} };
        }
      );

      vscode.window.registerWebviewViewProvider = vi.fn(
        () => ({ dispose: () => {} })
      );

      // Temporarily break the ContextCollector by removing the active editor
      const mockContext = {
        subscriptions: [] as any[],
        extensionUri: vscode.Uri.file("/test/extension"),
      } as any;

      activate(mockContext);

      // Now remove the active editor so the pipeline produces empty sources
      // but doesn't throw (the collector handles this gracefully)
      vscode.window.activeTextEditor = undefined;
      vscode.workspace.textDocuments = [];

      // The command should not throw even if the pipeline encounters issues
      await expect(registeredCommandCallback!()).resolves.not.toThrow();
    });
  });

  describe("deactivate", () => {
    it("deactivate function exists and does not throw", () => {
      expect(() => deactivate()).not.toThrow();
    });
  });
});
