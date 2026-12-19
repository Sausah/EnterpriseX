# EnterpriseX ERP — Windows Setup Script
$ErrorActionPreference = "Stop"

if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    Write-Host "Created .env from .env.example"
}

Write-Host "Installing workspace dependencies..."
npm install

Write-Host "Generating Prisma client..."
npm run db:generate

Write-Host "Building shared package..."
npm run build:shared

Write-Host "Done! To start the full stack with Docker Compose run:"
Write-Host "  docker compose up --build -d"
Write-Host "Then access the app at http://localhost:8080 (or http://localhost:3000)"
