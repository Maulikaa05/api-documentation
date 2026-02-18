# API Documentation Generator — Industry Edition v6

**Zero hardcoding · True technology independence · Real code extraction**

## Overview

This tool analyzes any API project's source code and generates beautiful, accurate documentation automatically. Every piece of information is extracted directly from your project — no placeholders, no guesses.

## Supported Languages & Frameworks

| Language | Frameworks |
|---|---|
| Python | FastAPI, Flask, Django, Starlette, Tornado, Litestar |
| JavaScript / TypeScript | Express, NestJS, Fastify, Koa, Hapi, AdonisJS |
| Go | Gin, Echo, Chi, Fiber, Gorilla Mux, net/http, HttpRouter |
| Java / Kotlin | Spring Boot, Micronaut, Quarkus, Vert.x |
| Ruby | Rails, Sinatra, Grape, Hanami |
| PHP | Laravel, Symfony, Slim, Lumen |
| Rust | Actix-web, Axum, Rocket, Warp |
| C# | ASP.NET Core, Minimal API |
| Elixir | Phoenix |
| Dart | Shelf |

## Key Features (v6 Improvements)

### From Code, Not Guesses
- Routes extracted via AST parsing of actual source files (no regex pattern guessing)
- Exact paths including nested routes like `/api/articles/{slug}/favorite`
- Request/response schemas derived from actual Pydantic models, TypeScript interfaces, Java DTOs

### Accurate Metadata
- **Git commit dates** — reads actual last commit via `git log`, never uses fake "today" dates
- **README status detection** — detects deprecated/unmaintained/beta projects and shows status banners
- **Base URL from config** — reads `.env`, `config.json`, uvicorn port, etc.

### Save to Project
- Export docs directly into your project's `docs/api/` folder
- Ready to commit with a suggested commit message
- Formats: Markdown, HTML, OpenAPI JSON

### Multi-Format Export
- HTML (interactive, with sidebar)
- Markdown (GitHub-ready)
- PDF
- DOCX
- OpenAPI JSON (Swagger/Postman-compatible)
- YAML (40-element spec)
- All formats as ZIP bundle

## Quick Start

```bash
npm install
npm start
# Open http://localhost:4000
```

## How It Works

1. Upload a ZIP of your project or paste a GitHub URL
2. The tool auto-detects your language and framework (15+ supported)
3. Language-specific extractors parse your actual routes, schemas, auth patterns
4. Git history and README are read for real metadata
5. An interactive HTML doc + multiple export formats are generated

## Pluggable Architecture

Each language has its own extractor in `engine/universalExtractor.js`:
- `extractDjangoRoutes()` — reads `urls.py`
- `extractFlaskRoutes()` — parses `@app.route` decorators
- `extractGoRoutes()` — handles Gin/Echo/Chi/Fiber router patterns
- `extractSpringRoutes()` — reads `@GetMapping` / `@RestController` annotations
- `extractRustRoutes()` — handles Actix-web, Axum, Rocket macros
- `extractCSharpRoutes()` — reads `[HttpGet]` / `app.MapGet()` patterns
- `extractElixirRoutes()` — reads Phoenix router
- ... and more

## License

MIT
