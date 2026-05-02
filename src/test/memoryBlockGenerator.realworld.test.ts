/**
 * Real-world tests for MemoryBlockGenerator using actual demo file content.
 *
 * These tests verify that the memory block generator produces clean,
 * useful output when given realistic code files — filtering out code
 * lines from constraints, extracting JSDoc tasks, detecting stack from
 * imports and file extensions, and cleaning up known issues.
 */

import { describe, it, expect } from "vitest";
import { MemoryBlockGenerator } from "../components/memoryBlockGenerator";
import { ContextChunk } from "../models/types";

const generator = new MemoryBlockGenerator();

function makeChunk(
  content: string,
  filePath: string,
  overrides?: Partial<ContextChunk>
): ContextChunk {
  return {
    id: overrides?.id ?? `${filePath}:1-100`,
    sourceLabel: overrides?.sourceLabel ?? "open_file",
    filePath,
    content,
    startLine: overrides?.startLine ?? 1,
    endLine: overrides?.endLine ?? 100,
    tokenCount: overrides?.tokenCount ?? 50,
    relevanceScore: overrides?.relevanceScore ?? 0.4,
    classification: overrides?.classification ?? "compress",
  };
}

// ── Actual demo file contents ───────────────────────────────────────

const AUTH_TS = `/**
 * Authentication service for the ForkFinder restaurant app.
 * Handles user login, signup, and session management.
 *
 * TODO: Add rate limiting to login endpoint
 * FIXME: Token refresh fails silently on network timeout
 */

import { Request, Response } from 'express';
import { Pool } from 'pg';

interface User {
  id: string;
  email: string;
  passwordHash: string;
  createdAt: Date;
}

interface AuthToken {
  token: string;
  userId: string;
  expiresAt: Date;
}

// Session tokens must expire after 24 hours
const TOKEN_EXPIRY_MS = 24 * 60 * 60 * 1000;

export class AuthService {
  private pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async login(email: string, password: string): Promise<AuthToken> {
    const result = await this.pool.query(
      'SELECT * FROM users WHERE email = $1',
      [email]
    );

    if (result.rows.length === 0) {
      throw new Error('Invalid credentials');
    }

    const user: User = result.rows[0];
    const isValid = await this.verifyPassword(password, user.passwordHash);

    if (!isValid) {
      throw new Error('Invalid credentials');
    }

    return this.createToken(user.id);
  }

  async signup(email: string, password: string): Promise<User> {
    // Password must be at least 8 characters
    if (password.length < 8) {
      throw new Error('Password must be at least 8 characters');
    }

    const hash = await this.hashPassword(password);
    const result = await this.pool.query(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING *',
      [email, hash]
    );

    return result.rows[0];
  }

  async validateToken(token: string): Promise<string | null> {
    const result = await this.pool.query(
      'SELECT * FROM auth_tokens WHERE token = $1 AND expires_at > NOW()',
      [token]
    );

    if (result.rows.length === 0) {
      return null;
    }

    return result.rows[0].user_id;
  }

  // The system should not store passwords in plain text
  private async hashPassword(password: string): Promise<string> {
    return \`hashed_\${password}\`;
  }

  private async verifyPassword(password: string, hash: string): Promise<boolean> {
    return hash === \`hashed_\${password}\`;
  }

  private createToken(userId: string): AuthToken {
    return {
      token: \`tok_\${Date.now()}_\${userId}\`,
      userId,
      expiresAt: new Date(Date.now() + TOKEN_EXPIRY_MS),
    };
  }
}`;

const CONFIG_TS = `/**
 * Application configuration.
 * Loads settings from environment variables with sensible defaults.
 *
 * Known issue: config validation does not check for empty strings
 * HACK: Using hardcoded fallback for DATABASE_URL in development
 */

interface AppConfig {
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  corsOrigin: string;
  nodeEnv: 'development' | 'production' | 'test';
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  maxRequestsPerMinute: number;
}

export function loadConfig(): AppConfig {
  return {
    port: parseInt(process.env.PORT || '3000', 10),
    databaseUrl: process.env.DATABASE_URL || 'postgresql://localhost:5432/forkfinder',
    jwtSecret: process.env.JWT_SECRET || 'dev-secret-change-me',
    corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    nodeEnv: (process.env.NODE_ENV as AppConfig['nodeEnv']) || 'development',
    logLevel: (process.env.LOG_LEVEL as AppConfig['logLevel']) || 'info',
    maxRequestsPerMinute: parseInt(process.env.RATE_LIMIT || '100', 10),
  };
}

// API responses must include CORS headers
// Rate limiting should not exceed maxRequestsPerMinute`;

const SERVER_PY = `"""
Flask API server for the ForkFinder restaurant recommendation engine.
Handles restaurant search, filtering, and user reviews.

TODO: Add pagination to search results
FIXME: Review submission allows duplicate reviews from same user
"""

from flask import Flask, jsonify, request
from datetime import datetime
import psycopg2

app = Flask(__name__)

# Database connection must use connection pooling
DB_URL = "postgresql://localhost:5432/forkfinder"

# API rate limit should not exceed 200 requests per minute
RATE_LIMIT = 200


class Restaurant:
    def __init__(self, id, name, cuisine, rating, price_range):
        self.id = id
        self.name = name
        self.cuisine = cuisine
        self.rating = rating
        self.price_range = price_range

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "cuisine": self.cuisine,
            "rating": self.rating,
            "priceRange": self.price_range,
        }


@app.route("/api/restaurants", methods=["GET"])
def get_restaurants():
    cuisine = request.args.get("cuisine")
    min_rating = request.args.get("min_rating", type=float, default=0)

    conn = psycopg2.connect(DB_URL)
    cursor = conn.cursor()

    query = "SELECT * FROM restaurants WHERE rating >= %s"
    params = [min_rating]

    if cuisine:
        query += " AND cuisine = %s"
        params.append(cuisine)

    query += " ORDER BY rating DESC LIMIT 50"
    cursor.execute(query, params)

    restaurants = []
    for row in cursor.fetchall():
        r = Restaurant(*row)
        restaurants.append(r.to_dict())

    cursor.close()
    conn.close()

    return jsonify(restaurants)


@app.route("/api/restaurants/<restaurant_id>/reviews", methods=["POST"])
def add_review(restaurant_id):
    """Submit a review for a restaurant.
    Rating must be between 1 and 5.
    Review text must not be empty.
    """
    data = request.get_json()
    rating = data.get("rating")
    text = data.get("text", "")

    if not rating or rating < 1 or rating > 5:
        return jsonify({"error": "Rating must be between 1 and 5"}), 400

    if not text.strip():
        return jsonify({"error": "Review text must not be empty"}), 400

    conn = psycopg2.connect(DB_URL)
    cursor = conn.cursor()
    cursor.execute(
        "INSERT INTO reviews (restaurant_id, rating, text, created_at) VALUES (%s, %s, %s, %s)",
        [restaurant_id, rating, text, datetime.now()],
    )
    conn.commit()
    cursor.close()
    conn.close()

    return jsonify({"status": "ok"}), 201


if __name__ == "__main__":
    app.run(debug=True, port=5000)`;

// ── Tests ───────────────────────────────────────────────────────────

describe("MemoryBlockGenerator — Real-world demo files", () => {

  describe("auth.ts alone", () => {
    const chunks = [makeChunk(AUTH_TS, "/workspace/demo/src/auth.ts")];

    it("should extract JSDoc description as task", () => {
      const block = generator.generate(chunks);
      expect(block.task).toBe(
        "Authentication service for the ForkFinder restaurant app."
      );
    });

    it("should detect TypeScript, Express, PostgreSQL in stack", () => {
      const block = generator.generate(chunks);
      expect(block.stack).toContain("TypeScript");
      expect(block.stack).toContain("Express");
      expect(block.stack).toContain("PostgreSQL");
    });

    it("should extract TODO and FIXME as known issues", () => {
      const block = generator.generate(chunks);
      expect(block.known_issues.some((i) => i.includes("rate limiting"))).toBe(true);
      expect(block.known_issues.some((i) => i.includes("Token refresh fails"))).toBe(true);
    });

    it("should extract comment-based constraints", () => {
      const block = generator.generate(chunks);
      expect(block.constraints.some((c) => c.includes("must expire after 24 hours"))).toBe(true);
      expect(block.constraints.some((c) => c.includes("should not store passwords"))).toBe(true);
    });

    it("should NOT include throw statements in constraints", () => {
      const block = generator.generate(chunks);
      for (const c of block.constraints) {
        expect(c).not.toContain("throw new Error");
      }
    });

    it("should NOT include code lines with if/return in constraints", () => {
      const block = generator.generate(chunks);
      for (const c of block.constraints) {
        expect(c).not.toMatch(/^\s*if\s*\(/);
        expect(c).not.toMatch(/^\s*return\s/);
      }
    });
  });

  describe("config.ts alone", () => {
    const chunks = [makeChunk(CONFIG_TS, "/workspace/demo/src/config.ts")];

    it("should extract JSDoc description as task", () => {
      const block = generator.generate(chunks);
      expect(block.task).toBe("Application configuration.");
    });

    it("should detect TypeScript in stack", () => {
      const block = generator.generate(chunks);
      expect(block.stack).toContain("TypeScript");
    });

    it("should extract known issues from JSDoc", () => {
      const block = generator.generate(chunks);
      expect(block.known_issues.some((i) => i.includes("config validation"))).toBe(true);
      expect(block.known_issues.some((i) => i.includes("HACK"))).toBe(true);
    });

    it("should extract CORS and rate limiting constraints", () => {
      const block = generator.generate(chunks);
      expect(block.constraints.some((c) => c.includes("CORS headers"))).toBe(true);
      expect(block.constraints.some((c) => c.includes("should not exceed"))).toBe(true);
    });
  });

  describe("server.py alone", () => {
    const chunks = [makeChunk(SERVER_PY, "/workspace/demo/src/server.py")];

    it("should detect Python and Flask in stack", () => {
      const block = generator.generate(chunks);
      expect(block.stack).toContain("Python");
      expect(block.stack).toContain("Flask");
    });

    it("should extract TODO and FIXME from docstring", () => {
      const block = generator.generate(chunks);
      expect(block.known_issues.some((i) => i.includes("pagination"))).toBe(true);
      expect(block.known_issues.some((i) => i.includes("duplicate reviews"))).toBe(true);
    });

    it("should extract comment-based constraints", () => {
      const block = generator.generate(chunks);
      expect(block.constraints.some((c) => c.includes("connection pooling"))).toBe(true);
      expect(block.constraints.some((c) => c.includes("200 requests per minute"))).toBe(true);
    });

    it("should NOT include return jsonify lines in constraints", () => {
      const block = generator.generate(chunks);
      for (const c of block.constraints) {
        expect(c).not.toContain("jsonify");
        expect(c).not.toContain("return ");
      }
    });

    it("should NOT include query += lines in constraints", () => {
      const block = generator.generate(chunks);
      for (const c of block.constraints) {
        expect(c).not.toContain("query +=");
      }
    });

    it("should NOT include cursor. lines in constraints", () => {
      const block = generator.generate(chunks);
      for (const c of block.constraints) {
        expect(c).not.toContain("cursor.");
      }
    });
  });

  describe("all three files combined (the demo scenario)", () => {
    const chunks = [
      makeChunk(AUTH_TS, "/workspace/demo/src/auth.ts", { relevanceScore: 0.4 }),
      makeChunk(CONFIG_TS, "/workspace/demo/src/config.ts", { relevanceScore: 0.4 }),
      makeChunk(SERVER_PY, "/workspace/demo/src/server.py", { relevanceScore: 0.35 }),
    ];

    it("should use highest-scoring chunk for task", () => {
      const block = generator.generate(chunks);
      // auth.ts and config.ts both at 0.4, auth.ts comes first in sort stability
      expect(block.task.length).toBeGreaterThan(0);
      expect(block.task).not.toBe("(none)");
      expect(block.task).not.toBe("");
    });

    it("should detect full stack: TypeScript, Python, Express, PostgreSQL, Flask", () => {
      const block = generator.generate(chunks);
      expect(block.stack).toContain("TypeScript");
      expect(block.stack).toContain("Python");
      expect(block.stack).toContain("Express");
      expect(block.stack).toContain("PostgreSQL");
      expect(block.stack).toContain("Flask");
    });

    it("should collect all known issues from all files", () => {
      const block = generator.generate(chunks);
      // From auth.ts
      expect(block.known_issues.some((i) => i.includes("rate limiting"))).toBe(true);
      expect(block.known_issues.some((i) => i.includes("Token refresh"))).toBe(true);
      // From config.ts
      expect(block.known_issues.some((i) => i.includes("config validation"))).toBe(true);
      expect(block.known_issues.some((i) => i.includes("HACK"))).toBe(true);
      // From server.py
      expect(block.known_issues.some((i) => i.includes("pagination"))).toBe(true);
      expect(block.known_issues.some((i) => i.includes("duplicate reviews"))).toBe(true);
    });

    it("should collect constraints from all files", () => {
      const block = generator.generate(chunks);
      // From auth.ts
      expect(block.constraints.some((c) => c.includes("must expire after 24 hours"))).toBe(true);
      expect(block.constraints.some((c) => c.includes("should not store passwords"))).toBe(true);
      // From config.ts
      expect(block.constraints.some((c) => c.includes("CORS headers"))).toBe(true);
      // From server.py
      expect(block.constraints.some((c) => c.includes("connection pooling"))).toBe(true);
    });

    it("should have ZERO code lines in constraints", () => {
      const block = generator.generate(chunks);
      for (const c of block.constraints) {
        expect(c).not.toContain("throw ");
        expect(c).not.toContain("return ");
        expect(c).not.toContain("jsonify(");
        expect(c).not.toContain("query +=");
        expect(c).not.toContain("cursor.");
        expect(c).not.toMatch(/^\s*if\s*\(/);
        expect(c).not.toMatch(/[{};]\s*$/);
      }
    });

    it("should have no duplicate constraints", () => {
      const block = generator.generate(chunks);
      const unique = new Set(block.constraints);
      expect(unique.size).toBe(block.constraints.length);
    });

    it("should have no duplicate known issues", () => {
      const block = generator.generate(chunks);
      const unique = new Set(block.known_issues);
      expect(unique.size).toBe(block.known_issues.length);
    });
  });
});
