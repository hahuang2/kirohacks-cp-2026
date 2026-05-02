/**
 * ContextLens extension entry point.
 *
 * Registers the "Analyze Context" command and the sidebar webview provider.
 * Auto-refreshes the sidebar when the active editor changes, files are
 * opened/closed, or documents are saved.
 *
 * Requirements: 12.1, 12.4
 */

import * as vscode from "vscode";
import { PipelineOrchestrator } from "./components/pipelineOrchestrator";
import { SidebarWebviewProvider } from "./webview/sidebarWebviewProvider";

/** Debounce delay in ms to avoid running the pipeline too frequently. */
const AUTO_REFRESH_DELAY_MS = 500;

export function activate(context: vscode.ExtensionContext): void {
  const provider = new SidebarWebviewProvider(context.extensionUri);

  // Register the sidebar webview provider
  const webviewDisposable = vscode.window.registerWebviewViewProvider(
    SidebarWebviewProvider.viewType,
    provider
  );

  // Shared function to run the pipeline and post results
  async function runPipeline(): Promise<void> {
    const orchestrator = new PipelineOrchestrator();
    try {
      const result = await orchestrator.execute();
      provider.postResult(result);
    } catch {
      // PipelineOrchestrator already handles error notifications
    }
  }

  // Debounce timer for auto-refresh
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;

  function scheduleRefresh(): void {
    if (refreshTimer) {
      clearTimeout(refreshTimer);
    }
    refreshTimer = setTimeout(() => {
      runPipeline();
    }, AUTO_REFRESH_DELAY_MS);
  }

  // Register the manual "Analyze Context" command
  const commandDisposable = vscode.commands.registerCommand(
    "contextlens.analyzeContext",
    runPipeline
  );

  // Auto-refresh when the active editor changes (switching tabs)
  const editorChangeDisposable = vscode.window.onDidChangeActiveTextEditor(
    () => {
      scheduleRefresh();
    }
  );

  // Auto-refresh when a document is saved
  const saveDisposable = vscode.workspace.onDidSaveTextDocument(() => {
    scheduleRefresh();
  });

  // Auto-refresh when a document is opened or closed
  const openDisposable = vscode.workspace.onDidOpenTextDocument(() => {
    scheduleRefresh();
  });

  const closeDisposable = vscode.workspace.onDidCloseTextDocument(() => {
    scheduleRefresh();
  });

  context.subscriptions.push(
    webviewDisposable,
    commandDisposable,
    editorChangeDisposable,
    saveDisposable,
    openDisposable,
    closeDisposable
  );
}

export function deactivate(): void {
  // No cleanup needed
}
