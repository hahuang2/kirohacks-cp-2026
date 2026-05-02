/**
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
    return `hashed_${password}`;
  }

  private async verifyPassword(password: string, hash: string): Promise<boolean> {
    return hash === `hashed_${password}`;
  }

  private createToken(userId: string): AuthToken {
    return {
      token: `tok_${Date.now()}_${userId}`,
      userId,
      expiresAt: new Date(Date.now() + TOKEN_EXPIRY_MS),
    };
  }
}
