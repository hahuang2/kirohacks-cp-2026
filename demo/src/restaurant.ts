/**
 * Restaurant service — handles CRUD operations for restaurants.
 * Uses PostgreSQL for persistence and Express for routing.
 */

import { Pool } from 'pg';

interface Restaurant {
  id: string;
  name: string;
  cuisine: string;
  rating: number;
  address: string;
  priceRange: '$' | '$$' | '$$$' | '$$$$';
}

interface MenuItem {
  id: string;
  restaurantId: string;
  name: string;
  price: number;
  description: string;
  calories: number;
}

export class RestaurantService {
  private pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async getAll(): Promise<Restaurant[]> {
    const result = await this.pool.query(
      'SELECT * FROM restaurants ORDER BY rating DESC'
    );
    return result.rows;
  }

  async getById(id: string): Promise<Restaurant | null> {
    const result = await this.pool.query(
      'SELECT * FROM restaurants WHERE id = $1',
      [id]
    );
    return result.rows[0] || null;
  }

  async getMenu(restaurantId: string): Promise<MenuItem[]> {
    const result = await this.pool.query(
      'SELECT * FROM menu_items WHERE restaurant_id = $1 ORDER BY price ASC',
      [restaurantId]
    );
    return result.rows;
  }

  // Rating must be between 1 and 5
  async updateRating(id: string, rating: number): Promise<void> {
    if (rating < 1 || rating > 5) {
      throw new Error('Rating must be between 1 and 5');
    }

    await this.pool.query(
      'UPDATE restaurants SET rating = $1 WHERE id = $2',
      [rating, id]
    );
  }

  async search(query: string, cuisine?: string): Promise<Restaurant[]> {
    let sql = 'SELECT * FROM restaurants WHERE name ILIKE $1';
    const params: any[] = [`%${query}%`];

    if (cuisine) {
      sql += ' AND cuisine = $2';
      params.push(cuisine);
    }

    sql += ' ORDER BY rating DESC LIMIT 20';
    const result = await this.pool.query(sql, params);
    return result.rows;
  }
}
