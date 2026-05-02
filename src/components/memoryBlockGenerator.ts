/**
 * MemoryBlockGenerator — generates structured memory blocks from
 * compressed/dropped context chunks.
 *
 * Extracts key information from chunks that are being removed or
 * compressed, preserving important details in a compact format:
 *  - **task**: From JSDoc/block comments, HTML headings, or first meaningful line.
 *  - **stack**: From file extensions, import statements, and content keywords.
 *  - **constraints**: Lines containing constraint patterns (must, should not, limit, require).
 *  - **known_issues**: Lines with TODO, FIXME, HACK, bug, issue — cleaned up for display.
 *
 * Fields default to empty string or empty array when no meaningful data is found.
 *
 * Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6
 */

import { ContextChunk, MemoryBlock } from "../models/types";

/**
 * Technology keywords to scan for in chunk content.
 * Matched case-insensitively as whole words.
 */
const TECHNOLOGY_KEYWORDS: string[] = [
  "TypeScript",
  "JavaScript",
  "Python",
  "Java",
  "React",
  "Angular",
  "Vue",
  "Express",
  "Node",
  "Django",
  "Flask",
  "PostgreSQL",
  "MySQL",
  "MongoDB",
  "Redis",
  "Docker",
  "Kubernetes",
  "AWS",
  "Azure",
  "GCP",
  "GraphQL",
  "REST",
  "CSS",
  "HTML",
  "Sass",
  "Webpack",
  "Vite",
  "esbuild",
];

/**
 * Map file extensions to technology names for stack detection.
 */
const EXTENSION_TO_TECH: Record<string, string> = {
  ".ts": "TypeScript",
  ".tsx": "TypeScript",
  ".js": "JavaScript",
  ".jsx": "JavaScript",
  ".py": "Python",
  ".java": "Java",
  ".rb": "Ruby",
  ".go": "Go",
  ".rs": "Rust",
  ".css": "CSS",
  ".scss": "Sass",
  ".sass": "Sass",
  ".html": "HTML",
  ".htm": "HTML",
  ".vue": "Vue",
  ".svelte": "Svelte",
  ".php": "PHP",
  ".cs": "C#",
  ".cpp": "C++",
  ".c": "C",
  ".swift": "Swift",
  ".kt": "Kotlin",
  ".sql": "SQL",
  ".json": "JSON",
  ".yaml": "YAML",
  ".yml": "YAML",
  ".xml": "XML",
  ".md": "Markdown",
};

/**
 * Map import package names to technology names.
 */
const IMPORT_TO_TECH: Record<string, string> = {
  express: "Express",
  pg: "PostgreSQL",
  mysql: "MySQL",
  mysql2: "MySQL",
  mongoose: "MongoDB",
  mongodb: "MongoDB",
  redis: "Redis",
  react: "React",
  "react-dom": "React",
  vue: "Vue",
  angular: "Angular",
  "@angular/core": "Angular",
  next: "Next.js",
  nuxt: "Nuxt",
  django: "Django",
  flask: "Flask",
  fastify: "Fastify",
  koa: "Koa",
  graphql: "GraphQL",
  "apollo-server": "GraphQL",
  prisma: "Prisma",
  "@prisma/client": "Prisma",
  sequelize: "Sequelize",
  typeorm: "TypeORM",
  jest: "Jest",
  mocha: "Mocha",
  vitest: "Vitest",
};

/**
 * Lines starting with these patterns are not meaningful task descriptions.
 */
const BAD_TASK_PATTERNS = [
  /^[:{}.#@*\/\\<>[\]]/,
  /^[;,)}\]]/,
  /^\/\//,
  /^\/\*/,
  /^<!--/,
  /^\s*$/,
  /^[a-z-]+\s*:/i,
  /^--[a-z]/i,
  /^import\s/,
  /^export\s/,
  /^const\s/,
  /^let\s/,
  /^var\s/,
  /^function\s/,
  /^class\s/,
  /^interface\s/,
  /^type\s/,
  /^enum\s/,
];

/**
 * Regex patterns for constraint lines.
 */
const CONSTRAINT_PATTERN = /\b(must|should\s+not|should not|cannot|limit|require)\b/i;

/**
 * Regex patterns for known issue lines.
 */
const ISSUE_PATTERN = /\b(bug|issue|TODO|FIXME|HACK)\b/i;

// ── Task extraction ─────────────────────────────────────────────────

/**
 * Extract the first meaningful description from a JSDoc or block comment.
 * Looks for /** ... *​/ or multi-line /* ... *​/ at the top of the content.
 */
function extractJsDocDescription(content: string): string | null {
  // Match /** ... */ block comments (JSDoc style)
  const jsdocMatch = content.match(/\/\*\*\s*\n?([\s\S]*?)\*\//);
  if (!jsdocMatch) {
    return null;
  }

  const body = jsdocMatch[1];
  const lines = body.split(/\r?\n/);

  // Collect description lines (stop at @param, @returns, etc.)
  const descLines: string[] = [];
  for (const line of lines) {
    const cleaned = line.replace(/^\s*\*\s?/, "").trim();
    if (cleaned.startsWith("@")) break;
    if (cleaned.length > 0) {
      descLines.push(cleaned);
    }
  }

  if (descLines.length === 0) {
    return null;
  }

  // Take the first sentence from the description
  const fullDesc = descLines.join(" ");
  const sentenceMatch = fullDesc.match(/^(.+?\.)\s/);
  if (sentenceMatch) {
    return sentenceMatch[1].trim();
  }

  // If no period-space, take the first line
  return descLines[0];
}

/**
 * Extract a title from # headings in Markdown content.
 */
function extractMarkdownTitle(content: string): string | null {
  const match = content.match(/^#\s+(.+)$/m);
  if (match && match[1].trim().length > 0) {
    return match[1].trim();
  }
  return null;
}

/**
 * Extract a title from HTML heading or title tags.
 */
function extractHtmlTitle(content: string): string | null {
  const patterns = [
    /<title[^>]*>([^<]+)<\/title>/i,
    /<h1[^>]*>([^<]+)<\/h1>/i,
    /<h2[^>]*>([^<]+)<\/h2>/i,
  ];
  for (const pattern of patterns) {
    const match = content.match(pattern);
    if (match && match[1].trim().length > 0) {
      return match[1].trim();
    }
  }
  return null;
}

/**
 * Check if a line is meaningful for task description.
 */
function isMeaningfulLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 3) return false;
  return !BAD_TASK_PATTERNS.some((p) => p.test(trimmed));
}

/**
 * Generate a readable name from a file path.
 */
function extractTaskFromFilePath(filePath: string): string {
  const fileName = filePath.split("/").pop() || filePath;
  if (!fileName || fileName === filePath) return "";
  const name = fileName.replace(/\.[^.]+$/, "").replace(/[-_]/g, " ");
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * Extract a meaningful task description from chunk content.
 *
 * Priority:
 *  1. JSDoc / block comment description
 *  2. Markdown heading
 *  3. HTML title/heading tags
 *  4. First meaningful line (skipping code syntax)
 *  5. Filename-based fallback
 */
function extractTask(content: string, filePath: string): string {
  const trimmed = content.trim();
  if (trimmed.length === 0) {
    return extractTaskFromFilePath(filePath);
  }

  // 1. Try JSDoc / block comment
  const jsdoc = extractJsDocDescription(trimmed);
  if (jsdoc) return jsdoc;

  // 2. Try Markdown heading
  const mdTitle = extractMarkdownTitle(trimmed);
  if (mdTitle) return mdTitle;

  // 3. Try HTML title/heading
  const htmlTitle = extractHtmlTitle(trimmed);
  if (htmlTitle) return htmlTitle;

  // 4. First meaningful line
  const lines = trimmed.split(/\r?\n/);
  for (const line of lines) {
    const cleaned = line.trim();
    if (isMeaningfulLine(cleaned)) {
      const sentenceMatch = cleaned.match(/^(.+?\.)\s/);
      if (sentenceMatch) return sentenceMatch[1].trim();
      return cleaned;
    }
  }

  // 5. Filename fallback
  return extractTaskFromFilePath(filePath);
}

// ── Stack extraction ────────────────────────────────────────────────

/**
 * Extract technology names from import/require statements.
 */
function extractImportTech(content: string): string[] {
  const found: string[] = [];

  // Match: import ... from 'package'
  const esImports = content.matchAll(/import\s+.*?\s+from\s+['"]([^'"./][^'"]*)['"]/g);
  for (const match of esImports) {
    const pkg = match[1].split("/")[0]; // handle scoped: @scope/pkg → @scope
    const scoped = match[1].startsWith("@") ? match[1].split("/").slice(0, 2).join("/") : pkg;
    const tech = IMPORT_TO_TECH[scoped] || IMPORT_TO_TECH[pkg];
    if (tech) found.push(tech);
  }

  // Match: require('package')
  const requires = content.matchAll(/require\s*\(\s*['"]([^'"./][^'"]*)['"]\s*\)/g);
  for (const match of requires) {
    const pkg = match[1].split("/")[0];
    const tech = IMPORT_TO_TECH[pkg];
    if (tech) found.push(tech);
  }

  // Match: from package import ... (Python)
  const pyImports = content.matchAll(/^from\s+(\w+)\s+import/gm);
  for (const match of pyImports) {
    const tech = IMPORT_TO_TECH[match[1]];
    if (tech) found.push(tech);
  }

  return found;
}

/**
 * Escape special regex characters in a string.
 */
function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Scan content, file paths, and import statements for technology keywords.
 */
function extractTechKeywords(content: string, filePaths: string[]): string[] {
  const found = new Set<string>();

  // From file extensions
  for (const fp of filePaths) {
    const dotIndex = fp.lastIndexOf(".");
    if (dotIndex !== -1) {
      const ext = fp.slice(dotIndex).toLowerCase();
      const tech = EXTENSION_TO_TECH[ext];
      if (tech) found.add(tech);
    }
  }

  // From import statements
  for (const tech of extractImportTech(content)) {
    found.add(tech);
  }

  // From content keyword scanning
  const lowerContent = content.toLowerCase();
  for (const keyword of TECHNOLOGY_KEYWORDS) {
    const lowerKeyword = keyword.toLowerCase();
    const regex = new RegExp(`\\b${escapeRegex(lowerKeyword)}\\b`);
    if (regex.test(lowerContent)) {
      found.add(keyword);
    }
  }

  return Array.from(found);
}

// ── Constraint & issue extraction ───────────────────────────────────

/**
 * Clean a comment line for display.
 * Strips comment prefixes like //, *, /**, #, <!-- -->
 */
function cleanCommentLine(line: string): string {
  return line
    .replace(/^\s*\/\/\s*/, "")
    .replace(/^\s*\*\s*/, "")
    .replace(/^\s*#\s*/, "")
    .replace(/^\s*<!--\s*/, "")
    .replace(/\s*-->\s*$/, "")
    .trim();
}

/**
 * Patterns that indicate a line is actual code, not a human-written constraint.
 * Used to filter out false positives from constraint extraction.
 */
const CODE_LINE_PATTERNS = [
  /^\s*(throw|return|if|else|for|while|switch|case)\b/,
  /^\s*(const|let|var|function|class|interface|type|enum)\b/,
  /^\s*(import|export|from)\b/,
  /[{};()=>]\s*$/,
  /^\s*\w+\s*\(/,           // function calls: foo(
  /^\s*\w+\.\w+\s*\(/,      // method calls: obj.method(
  /['"`]\s*\)\s*[,;]?\s*$/,  // string argument endings: "text"),
  /^\s*query\s*\+=/,         // SQL query building
  /^\s*cursor\./,            // database cursor calls
  /^\s*return\s+/,           // return statements
  /jsonify\s*\(/,            // Flask jsonify calls
];

/**
 * Check if a line looks like actual code rather than a comment/constraint.
 */
function isCodeLine(line: string): boolean {
  const trimmed = line.trim();
  return CODE_LINE_PATTERNS.some((p) => p.test(trimmed));
}

/**
 * Extract lines matching constraint patterns from content.
 * Filters out lines that look like code (throw, return, if, etc.)
 */
function extractConstraints(content: string): string[] {
  const lines = content.split(/\r?\n/);
  const constraints: string[] = [];
  const seen = new Set<string>();

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length > 0 && CONSTRAINT_PATTERN.test(trimmed) && !isCodeLine(trimmed)) {
      const cleaned = cleanCommentLine(trimmed);
      if (cleaned.length > 0 && !isCodeLine(cleaned) && !seen.has(cleaned)) {
        seen.add(cleaned);
        constraints.push(cleaned);
      }
    }
  }

  return constraints;
}

/**
 * Extract lines matching known issue patterns from content.
 * Cleans up comment prefixes for nicer display.
 */
function extractKnownIssues(content: string): string[] {
  const lines = content.split(/\r?\n/);
  const issues: string[] = [];
  const seen = new Set<string>();

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length > 0 && ISSUE_PATTERN.test(trimmed)) {
      const cleaned = cleanCommentLine(trimmed);
      if (cleaned.length > 0 && !seen.has(cleaned)) {
        seen.add(cleaned);
        issues.push(cleaned);
      }
    }
  }

  return issues;
}

// ── Main generator ──────────────────────────────────────────────────

/**
 * Generate a structured memory block from compressed/dropped chunks.
 */
export function generate(chunks: ContextChunk[]): MemoryBlock {
  if (chunks.length === 0) {
    return {
      task: "",
      stack: "",
      constraints: [],
      known_issues: [],
    };
  }

  // Find the highest-scoring chunk for task extraction
  const sortedByScore = [...chunks].sort(
    (a, b) => b.relevanceScore - a.relevanceScore
  );
  const highestScoringChunk = sortedByScore[0];

  // Extract task
  const task = extractTask(highestScoringChunk.content, highestScoringChunk.filePath);

  // Combine all chunk content
  const allContent = chunks.map((c) => c.content).join("\n");

  // Collect all file paths
  const allFilePaths = [...new Set(chunks.map((c) => c.filePath))];

  // Extract stack
  const techKeywords = extractTechKeywords(allContent, allFilePaths);
  const stack = techKeywords.join(", ");

  // Extract constraints and known issues
  const constraints = extractConstraints(allContent);
  const known_issues = extractKnownIssues(allContent);

  return {
    task,
    stack,
    constraints,
    known_issues,
  };
}

/**
 * MemoryBlockGenerator class providing the interface defined in the design document.
 */
export class MemoryBlockGenerator {
  generate(chunks: ContextChunk[]): MemoryBlock {
    return generate(chunks);
  }
}
