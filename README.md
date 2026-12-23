# Product Catalogue App

A full-stack **Product Catalogue** web application built with **Next.js (App Router)**, **Express.js**, **TypeScript**, and **MongoDB 8.0 (Mongoose)** — featuring authentication, role-based user management, full product management, decoupled local/ImageKit media storage, and three third-party AI & translation integrations.

> See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for a concise summary of architectural decisions and trade-offs.

---

## Features

1. **User Authentication** — Register, login, logout, session check (`/api/auth/me`), self-profile edit, and password change using `HttpOnly` JWT cookies (`SameSite=Lax`, `Secure` in production) with `tokenVersion` session invalidation on password change.
2. **User Management (Admin)** — Paginated user console with search, role (`admin`/`user`) and status (`active`/`inactive`) filters, create/edit/delete dialogs, and server guards preventing self-delete, self-demotion, self-deactivation, and removing the last active admin.
3. **Product Management** — Grid & table views, KPI strip, debounced search, category/status filters, sorting, pagination, integer `priceCents` money handling (no floating-point errors), tags, owner/admin authorization, and offline SVG sample illustrations.
4. **AI Product Image Enhancement & Generation (Gemini Image API)** — Upload JPEG/PNG/WebP (max 5 MB, magic-byte checked) or attach a safe HTTPS image URL, then enhance with presets (`studio_lighting`, `clean_white_bg`, `lifestyle_upgrade`, `sharp_ecommerce`) or generate a studio image from scratch via `@google/genai`. Includes an accessible keyboard-friendly **Before / After comparison slider**.
5. **AI Product Description Generation (Gemini Text API)** — Generates structured product copy and suggested tags using `@google/genai` JSON schema output, with configurable tone, length, language, and key features.
6. **Multi-Language Translation (Microsoft Azure AI Translator v3.0)** — Translates product name and description and persists saved translations per product with language-switcher pills. **Strictly restricted to 5 languages:** English (`en`), Gujarati (`gu`), Hindi (`hi`), Spanish (`es`), and French (`fr`).
7. **Clear Error Handling & Toast Feedback** — Unified `{ error: { code, message, severity, fieldErrors? } }` JSON error envelope across all API routes paired with bottom-left color-coded `sonner` toast notifications (**red** for errors, **amber** for warnings, **green** for success).

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui (Radix), Lucide Icons, `next-themes`, `react-hook-form`, `zod`, `@hookform/resolvers`, `sonner` |
| **Backend** | Node.js (v20+), Express.js, TypeScript (`tsx`), `helmet`, `cors`, `express-rate-limit`, `cookie-parser`, `bcryptjs`, `jsonwebtoken`, `zod` |
| **Database** | **MongoDB 8.0 + Mongoose** *(sole database — no Docker required)* |
| **Storage** | `multer` (`memoryStorage`) + `backend/src/services/storage.service.ts` (`local` disk under `backend/uploads/` by default, drop-in `@imagekit/nodejs` CDN switch for production) |
| **Third-Party APIs** | `@google/genai` (Gemini Image `gemini-nano-banana-2.1` + Gemini Text `gemini-3.8-flash`), Microsoft Azure AI Translator v3.0 (REST) |
| **Testing** | `vitest`, `supertest`, `mongodb-memory-server` |

---

## Prerequisites

- **Node.js** `v20+` and `npm`
- **MongoDB 8.0** running locally (`mongod` on `127.0.0.1:27017`) **or** a MongoDB Atlas connection string
- *(Optional)* API keys to exercise live third-party endpoints:
  - `GEMINI_API_KEY` — Google AI Studio key (covers both image and description APIs)
  - `AZURE_TRANSLATOR_KEY` — Microsoft Azure AI Translator key (Free F0: 2M chars/month)
  - `AZURE_TRANSLATOR_REGION` — Azure Translator resource region (e.g. `centralindia`, `eastus`)
  - `AZURE_TRANSLATOR_ENDPOINT` — *(optional)* defaults to `https://api.cognitive.microsofttranslator.com`

> **No API keys yet?** The entire app (auth, user management, product CRUD, local image uploads, filters, and UI) works completely without them. Calling AI or translation endpoints without a key returns HTTP `503` with a clear amber warning toast naming the missing environment variable — no silent fake fallbacks.

---

## Quick Start (Run From Scratch)

### 1. Install dependencies

From the repository root:

```bash
npm install
npm run install:all
```

*(Or run `npm install` separately inside `backend/` and `frontend/`.)*

### 2. Configure environment files

Copy the example templates (never commit `.env` files):

```bash
# macOS / Linux
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
```

```powershell
# Windows PowerShell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env.local
```

Update `backend/.env`:
- `MONGODB_URI` — your local MongoDB or MongoDB Atlas URI (default: `mongodb://127.0.0.1:27017/catalogue_app`)
- `JWT_SECRET` — generate a random 32+ character string, e.g.:
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```
- `GEMINI_API_KEY` — *(optional)* enables image enhancement/generation and description generation
- `AZURE_TRANSLATOR_KEY` & `AZURE_TRANSLATOR_REGION` — *(optional)* enables live translation into `en`, `gu`, `hi`, `es`, `fr`

### 3. Ensure MongoDB is running

Start your local MongoDB 8.0 server (or point `MONGODB_URI` to MongoDB Atlas). Example on Windows if not installed as a service:

```powershell
mkdir .mongodb-data -Force
& "C:\Program Files\MongoDB\Server\8.0\bin\mongod.exe" --dbpath .\.mongodb-data --bind_ip 127.0.0.1 --port 27017
```

### 4. Seed sample users & products

```bash
npm run seed
```

Default **development-only** seeded accounts (overridable via `SEED_*` variables in `backend/.env`):

| Role | Email | Password |
| --- | --- | --- |
| **Admin** | `admin@catalogue.local` | `Admin1234!` |
| **User (Editor)** | `editor@catalogue.local` | `Editor1234!` |

### 5. Start the application

Single command from the repository root:

```bash
npm run dev
```

Or in two separate terminals:

```bash
# Terminal 1 — API (http://localhost:5000)
cd backend && npm run dev

# Terminal 2 — Web UI (http://localhost:3000)
cd frontend && npm run dev
```

Open **http://localhost:3000** in your browser.

---

## Switching Image Storage to ImageKit (Production)

Images default to local disk (`backend/uploads/`, git-ignored, served safely at `/uploads`). To switch to **ImageKit CDN** without any code changes, set in `backend/.env`:

```env
STORAGE_PROVIDER=imagekit
IMAGEKIT_PUBLIC_KEY=your_public_key
IMAGEKIT_PRIVATE_KEY=your_private_key
IMAGEKIT_URL_ENDPOINT=https://ik.imagekit.io/your_id
IMAGEKIT_FOLDER=/catalogue-app
```

---

## REST API Reference

All responses use unified JSON errors: `{ "error": { "code", "message", "severity", "fieldErrors?" } }`.

| Group | Method & Path | Access | Description |
| --- | --- | --- | --- |
| **Health** | `GET /api/health` | Public | Server, DB, storage mode, and integration readiness booleans |
| **Auth** | `POST /api/auth/register` | Public | Register account (`role: "user"` locked server-side) |
| **Auth** | `POST /api/auth/login` | Public | Sign in and set `HttpOnly` JWT cookie |
| **Auth** | `POST /api/auth/logout` | Public | Clear auth cookie |
| **Auth** | `GET /api/auth/me` | Auth | Current user profile |
| **Auth** | `PATCH /api/auth/me` | Auth | Update own name or email |
| **Auth** | `POST /api/auth/change-password` | Auth | Verify current password, update hash, revoke older sessions |
| **Users** | `GET /api/users` | Admin | Search, filter (`role`, `isActive`), paginate users |
| **Users** | `GET /api/users/:id` | Admin | Get single user |
| **Users** | `POST /api/users` | Admin | Create user with assigned role |
| **Users** | `PATCH /api/users/:id` | Admin | Update user (guards self/last-admin) |
| **Users** | `DELETE /api/users/:id` | Admin | Delete user (guards self/last-admin) |
| **Products** | `GET /api/products` | Auth | Search, filter (`category`, `status`), sort, paginate + KPI stats |
| **Products** | `GET /api/products/categories` | Auth | Distinct categories |
| **Products** | `GET /api/products/:id` | Auth | Single product with saved translations |
| **Products** | `POST /api/products` | Auth | Create product |
| **Products** | `PATCH /api/products/:id` | Owner/Admin | Update product & clean up replaced stored images |
| **Products** | `DELETE /api/products/:id` | Owner/Admin | Delete product & best-effort image cleanup |
| **Products** | `POST /api/products/:id/translations` | Owner/Admin | Save/upsert translation (`en`, `gu`, `hi`, `es`, `fr`) |
| **Products** | `DELETE /api/products/:id/translations/:lang` | Owner/Admin | Remove a saved translation |
| **Products** | `POST /api/products/upload-image` | Auth | Upload JPEG/PNG/WebP image via `storage.service.ts` |
| **AI** | `POST /api/integrations/enhance-image` | Auth | Enhance uploaded/URL image or generate studio image via Gemini |
| **AI** | `POST /api/integrations/generate-description` | Auth | Generate structured description & tags via Gemini |
| **Translate** | `POST /api/integrations/translate` | Auth | Translate text via Azure Translator v3.0 (`en`, `gu`, `hi`, `es`, `fr`) |

---

## Testing & Verification

```bash
# Backend automated tests (Vitest + Supertest + mongodb-memory-server)
cd backend && npm test

# Type-checking
npm run typecheck

# Frontend lint
cd frontend && npm run lint

# Production builds
npm run build
```

---

## Short Implementation Note (What Was Built & Why)

I built the catalogue app as two clean TypeScript services (`backend/` Express + Mongoose, `frontend/` Next.js App Router + Tailwind CSS + shadcn/ui) so reviewers can read, run, and verify each layer independently. Authentication uses `HttpOnly` JWT cookies with per-request active-user and `tokenVersion` checks to protect against XSS and stale sessions. Product prices are stored as integer `priceCents` to prevent floating-point errors, image uploads are isolated behind `storage.service.ts` (local disk for effortless setup, drop-in ImageKit CDN for production) with ownership provenance to block cross-user asset deletion, and all external integrations (Gemini Image, Gemini Text, Microsoft Azure AI Translator v3.0 restricted to `en/gu/hi/es/fr`) fail transparently with HTTP `503` warnings when keys are omitted instead of faking responses.

---

## Deployment Note (Cross-Domain Cookies)

Auth cookies use `SameSite=Lax` (ideal for `localhost:3000` ↔ `localhost:5000` or same-site subdomains like `app.example.com` ↔ `api.example.com`). If deploying frontend and backend on different root domains, place them behind a single reverse proxy or update cookie `sameSite` / `secure` settings accordingly.
