-- ForkFinder database schema
-- PostgreSQL 16+

-- TODO: Add indexes for search performance
-- FIXME: Missing cascade delete on restaurant removal

CREATE TABLE IF NOT EXISTS restaurants (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name        VARCHAR(255) NOT NULL,
    cuisine     VARCHAR(100) NOT NULL,
    rating      DECIMAL(2,1) DEFAULT 0.0 CHECK (rating >= 0 AND rating <= 5),
    price_range VARCHAR(4) CHECK (price_range IN ('$', '$$', '$$$', '$$$$')),
    address     TEXT,
    latitude    DECIMAL(10, 7),
    longitude   DECIMAL(10, 7),
    created_at  TIMESTAMP DEFAULT NOW(),
    updated_at  TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS menu_items (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    restaurant_id   UUID NOT NULL REFERENCES restaurants(id),
    name            VARCHAR(255) NOT NULL,
    description     TEXT,
    price           INTEGER NOT NULL,  -- stored in cents
    calories        INTEGER,
    category        VARCHAR(100),
    is_available    BOOLEAN DEFAULT true,
    created_at      TIMESTAMP DEFAULT NOW()
);

-- User accounts require email verification
CREATE TABLE IF NOT EXISTS users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email           VARCHAR(255) UNIQUE NOT NULL,
    password_hash   VARCHAR(255) NOT NULL,
    display_name    VARCHAR(100),
    is_verified     BOOLEAN DEFAULT false,
    created_at      TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reviews (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    restaurant_id   UUID NOT NULL REFERENCES restaurants(id),
    user_id         UUID NOT NULL REFERENCES users(id),
    rating          INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
    text            TEXT NOT NULL,
    created_at      TIMESTAMP DEFAULT NOW(),
    -- Each user should not submit more than one review per restaurant
    UNIQUE(restaurant_id, user_id)
);

CREATE TABLE IF NOT EXISTS auth_tokens (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id),
    token       VARCHAR(255) UNIQUE NOT NULL,
    expires_at  TIMESTAMP NOT NULL,
    created_at  TIMESTAMP DEFAULT NOW()
);
