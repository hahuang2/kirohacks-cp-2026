/**
 * ForkFinder client-side application.
 * Handles restaurant search, filtering, and display.
 *
 * HACK: Using setTimeout instead of proper debounce for search
 * TODO: Add loading spinner during API calls
 */

const API_BASE = '/api';

// Search results must not exceed 50 items
const MAX_RESULTS = 50;

async function searchRestaurants(query, cuisine) {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (cuisine) params.set('cuisine', cuisine);

    const response = await fetch(`${API_BASE}/restaurants?${params}`);
    if (!response.ok) {
        throw new Error(`Search failed: ${response.statusText}`);
    }

    const data = await response.json();
    return data.slice(0, MAX_RESULTS);
}

function createRestaurantCard(restaurant) {
    const card = document.createElement('article');
    card.className = 'restaurant-card';
    card.innerHTML = `
        <h3>${escapeHtml(restaurant.name)}</h3>
        <p class="cuisine">${escapeHtml(restaurant.cuisine)}</p>
        <div class="rating">
            ${'★'.repeat(Math.round(restaurant.rating))}${'☆'.repeat(5 - Math.round(restaurant.rating))}
            <span>${restaurant.rating.toFixed(1)}</span>
        </div>
        <p class="price">${restaurant.priceRange}</p>
    `;
    return card;
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function renderResults(restaurants) {
    const container = document.getElementById('results');
    container.innerHTML = '';

    if (restaurants.length === 0) {
        container.innerHTML = '<p class="no-results">No restaurants found.</p>';
        return;
    }

    for (const restaurant of restaurants) {
        container.appendChild(createRestaurantCard(restaurant));
    }
}

// Initialize search
document.getElementById('search-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const query = document.getElementById('search-input').value;
    const cuisine = document.getElementById('cuisine-filter').value;

    try {
        const results = await searchRestaurants(query, cuisine);
        renderResults(results);
    } catch (error) {
        console.error('Search error:', error);
    }
});

// Dark mode toggle
document.getElementById('dark-mode-toggle').addEventListener('change', (e) => {
    document.body.classList.toggle('dark-mode', e.target.checked);
});
