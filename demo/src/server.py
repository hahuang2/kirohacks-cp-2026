"""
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
    app.run(debug=True, port=5000)
