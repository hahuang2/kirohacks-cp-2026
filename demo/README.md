# ForkFinder

A restaurant discovery app built with TypeScript, Express, and PostgreSQL.

## Features

- Browse restaurants by cuisine type
- View menus with prices and calorie counts
- User authentication with JWT tokens
- Dark mode support
- Mobile-responsive design

## Getting Started

1. Install dependencies: `npm install`
2. Set up the database: `npm run db:migrate`
3. Start the server: `npm run dev`

## Architecture

- **Backend**: Express + TypeScript + PostgreSQL
- **Frontend**: HTML/CSS/JS (no framework)
- **Auth**: JWT-based session tokens

## Known Issues

- Token refresh fails on network timeout (see auth.ts)
- Config validation doesn't check for empty strings
- Rate limiting not yet implemented on auth endpoints
