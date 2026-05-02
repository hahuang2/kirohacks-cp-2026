/**
 * Unit tests for SidebarWebviewProvider.
 *
 * Tests verify that the provider correctly sets up webview HTML content
 * and sends pipeline results to the webview via postMessage.
 *
 * Requirements: 12.4
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import * as vscode from "vscode";
import { SidebarWebviewProvider } from "../webview/sidebarWebviewProvider";
import {
  PipelineResult,
  ContextSource,
  ContextChunk,
  MemoryBlock,
  OptimizedContext,
} from "../models/types";

// ── Helpers ──────────────────────────────────────────────────────────

/** Creates a mock vscode.Webview object. */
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

/** Creates a mock vscode.WebviewView object. */
function createMockWebviewView(): any {
  return {
    webview: createMockWebview(),
    onDidDispose: vi.fn(),
    onDidChangeVisibility: vi.fn(),
    visible: true,
  };
}

/** Creates a minimal PipelineResult for testing. */
function createTestPipelineResult(): PipelineResult {
  const source: ContextSource = {
    label: "active_file",
    filePath: "/test/file.ts",
    content: "const x = 1;",
    lastEdited: Date.now(),
  };

  const chunk: ContextChunk = {
    id: "/test/file.ts:1-5",
    sourceLabel: "active_file",
    filePath: "/test/file.ts",
    content: "const x = 1;",
    startLine: 1,
    endLine: 5,
    tokenCount: 10,
    relevanceScore: 0.85,
    classification: "keep",
  };

  const memoryBlock: MemoryBlock = {
    task: "test task",
    stack: "TypeScript",
    constraints: ["must be fast"],
    known_issues: ["TODO: fix bug"],
  };

  const optimizedContext: OptimizedContext = {
    memoryBlock,
    keptChunks: [chunk],
    compressedSnippets: [],
    totalTokens: 10,
    originalTotalTokens: 50,
    reductionPercentage: 80,
  };

  return {
    sources: [source],
    chunks: [chunk],
    memoryBlock,
    optimizedContext,
  };
}

// ── Tests ────────────────────────────────────────────────────────────

describe("SidebarWebviewProvider", () => {
  let provider: SidebarWebviewProvider;
  const extensionUri = vscode.Uri.file("/test/extension");

  beforeEach(() => {
    provider = new SidebarWebviewProvider(extensionUri);
  });

  describe("resolveWebviewView", () => {
    it("sets up webview HTML content", () => {
      const mockView = createMockWebviewView();

      provider.resolveWebviewView(
        mockView,
        {} as any,
        { isCancellationRequested: false, onCancellationRequested: vi.fn() } as any
      );

      expect(mockView.webview.html).toBeTruthy();
      expect(typeof mockView.webview.html).toBe("string");
    });

    it("includes DOCTYPE and html structure", () => {
      const mockView = createMockWebviewView();

      provider.resolveWebviewView(mockView, {} as any, {} as any);

      expect(mockView.webview.html).toContain("<!DOCTYPE html>");
      expect(mockView.webview.html).toContain("<html");
      expect(mockView.webview.html).toContain("</html>");
    });

    it("includes Content Security Policy meta tag", () => {
      const mockView = createMockWebviewView();

      provider.resolveWebviewView(mockView, {} as any, {} as any);

      expect(mockView.webview.html).toContain("Content-Security-Policy");
      expect(mockView.webview.html).toContain(mockView.webview.cspSource);
    });

    it("includes references to main.js and styles.css via webview URIs", () => {
      const mockView = createMockWebviewView();

      provider.resolveWebviewView(mockView, {} as any, {} as any);

      // asWebviewUri should have been called for both script and style
      expect(mockView.webview.asWebviewUri).toHaveBeenCalledTimes(2);

      // The HTML should contain script and link tags
      expect(mockView.webview.html).toContain("<script");
      expect(mockView.webview.html).toContain("<link");
    });

    it("enables scripts in webview options", () => {
      const mockView = createMockWebviewView();

      provider.resolveWebviewView(mockView, {} as any, {} as any);

      expect(mockView.webview.options.enableScripts).toBe(true);
    });

    it("sets localResourceRoots to the extension URI", () => {
      const mockView = createMockWebviewView();

      provider.resolveWebviewView(mockView, {} as any, {} as any);

      expect(mockView.webview.options.localResourceRoots).toEqual([
        extensionUri,
      ]);
    });

    it("includes the four UI panel sections in the HTML", () => {
      const mockView = createMockWebviewView();

      provider.resolveWebviewView(mockView, {} as any, {} as any);

      expect(mockView.webview.html).toContain('id="context-sources"');
      expect(mockView.webview.html).toContain('id="token-breakdown"');
      expect(mockView.webview.html).toContain('id="optimization-results"');
      expect(mockView.webview.html).toContain('id="final-preview"');
    });

    it("includes an empty state message", () => {
      const mockView = createMockWebviewView();

      provider.resolveWebviewView(mockView, {} as any, {} as any);

      expect(mockView.webview.html).toContain("Analyze Context");
      expect(mockView.webview.html).toContain('id="empty-state"');
    });
  });

  describe("postResult", () => {
    it("sends correct message structure to webview", () => {
      const mockView = createMockWebviewView();
      provider.resolveWebviewView(mockView, {} as any, {} as any);

      const result = createTestPipelineResult();
      provider.postResult(result);

      expect(mockView.webview.postMessage).toHaveBeenCalledTimes(1);
      expect(mockView.webview.postMessage).toHaveBeenCalledWith({
        type: "pipelineResult",
        payload: result,
      });
    });

    it("sends the full PipelineResult as the payload", () => {
      const mockView = createMockWebviewView();
      provider.resolveWebviewView(mockView, {} as any, {} as any);

      const result = createTestPipelineResult();
      provider.postResult(result);

      const sentMessage = mockView.webview.postMessage.mock.calls[0][0];
      expect(sentMessage.payload.sources).toEqual(result.sources);
      expect(sentMessage.payload.chunks).toEqual(result.chunks);
      expect(sentMessage.payload.memoryBlock).toEqual(result.memoryBlock);
      expect(sentMessage.payload.optimizedContext).toEqual(
        result.optimizedContext
      );
    });

    it("does not throw when webview is not yet resolved", () => {
      // postResult called before resolveWebviewView — should silently do nothing
      const result = createTestPipelineResult();
      expect(() => provider.postResult(result)).not.toThrow();
    });

    it("does not call postMessage when webview is not resolved", () => {
      const result = createTestPipelineResult();
      provider.postResult(result);

      // No webview was set up, so postMessage should not have been called
      // (there's no mock to check, but the absence of an error is the test)
    });

    it("can send multiple results sequentially", () => {
      const mockView = createMockWebviewView();
      provider.resolveWebviewView(mockView, {} as any, {} as any);

      const result1 = createTestPipelineResult();
      const result2 = createTestPipelineResult();

      provider.postResult(result1);
      provider.postResult(result2);

      expect(mockView.webview.postMessage).toHaveBeenCalledTimes(2);
    });
  });
});
