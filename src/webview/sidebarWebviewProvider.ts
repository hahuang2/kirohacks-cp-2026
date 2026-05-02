/**
 * SidebarWebviewProvider manages the ContextLens sidebar webview lifecycle
 * and message passing between the extension host and the webview UI.
 *
 * Implements vscode.WebviewViewProvider to provide the sidebar panel content.
 *
 * Requirements: 12.4, 8.1
 */

import * as vscode from "vscode";
import { PipelineResult } from "../models/types";

/** Message structure sent from the extension host to the webview. */
export interface WebviewMessage {
  type: "pipelineResult";
  payload: PipelineResult;
}

export class SidebarWebviewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = "contextlens.sidebarView";

  private _webviewView: vscode.WebviewView | undefined;

  constructor(private readonly _extensionUri: vscode.Uri) {}

  /**
   * Called by VS Code when the webview view is first made visible.
   * Sets up the webview options and HTML content.
   */
  public resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken
  ): void {
    this._webviewView = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this._extensionUri],
    };

    webviewView.webview.html = this._getHtmlContent(webviewView.webview);
  }

  /**
   * Sends a PipelineResult to the webview for rendering.
   * If the webview is not yet available, the message is silently dropped.
   */
  public postResult(result: PipelineResult): void {
    if (this._webviewView) {
      const message: WebviewMessage = {
        type: "pipelineResult",
        payload: result,
      };
      this._webviewView.webview.postMessage(message);
    }
  }

  /**
   * Generates the HTML content for the webview, including CSP headers
   * and references to the webview JavaScript and CSS assets.
   */
  private _getHtmlContent(webview: vscode.Webview): string {
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this._extensionUri, "src", "webview", "main.js")
    );
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this._extensionUri, "src", "webview", "styles.css")
    );

    const cspSource = webview.cspSource;

    return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy"
    content="default-src 'none'; style-src ${cspSource} 'unsafe-inline'; script-src ${cspSource};">
  <link rel="stylesheet" href="${styleUri}">
  <title>ContextLens</title>
</head>
<body>
  <div id="app">
    <div id="empty-state">
      <p>Run the <strong>Analyze Context</strong> command to inspect your context.</p>
    </div>
    <div id="results" style="display:none;">
      <section id="context-sources" class="panel">
        <h2>Context Sources</h2>
        <div id="sources-list"></div>
      </section>
      <section id="token-breakdown" class="panel">
        <h2>Token Breakdown</h2>
        <div id="token-total"></div>
        <div id="token-bars"></div>
      </section>
      <section id="optimization-results" class="panel">
        <h2>Optimization Results</h2>
        <div id="optimization-summary"></div>
        <div id="chunks-list"></div>
      </section>
      <section id="final-preview" class="panel">
        <h2>Final Context Preview</h2>
        <div id="preview-stats"></div>
        <pre id="preview-text"></pre>
      </section>
    </div>
  </div>
  <script src="${scriptUri}"></script>
</body>
</html>`;
  }
}
