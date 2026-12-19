#!/usr/bin/env bash
set -euo pipefail

if [ ! -f ".env" ]; then
  cp .env.example .env
  echo "Created .env from .env.example"
fi

echo "Installing workspace dependencies..."
npm install

echo "Generating Prisma client..."
npm run db:generate

echo "Building shared package..."
npm run build:shared

echo "Done! Run 'docker compose up --build -d' to start EnterpriseX ERP."
