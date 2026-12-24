# Smart Catalogue

A full-stack **Smart Catalogue** web application built with **Next.js (App Router)**, **Express.js**, **TypeScript**, and **MongoDB 8.0 (Mongoose)** — featuring authentication, role-based user management, multi-image product management, decoupled local/ImageKit media storage, and three third-party AI & translation integrations.

> See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for a concise summary of architectural decisions and trade-offs.

---

## Features

1. **User Authentication & Account Controls**
   - Register, login, logout, session check (`/api/auth/me`), self-profile edit, and password change using `HttpOnly` JWT cookies (`SameSite=Lax`, `Secure` in production) with `tokenVersion` session invalidation on password change.
   - Specific login error reasons (`USER_NOT_FOUND`, `INVALID_PASSWORD`, `ACCOUNT_INACTIVE`), sign-out confirmation dialog, light/dark mode toggle, and bottom-left toast notifications only.
2. **User Management (Admin)**
   - Paginated user console with search, role (`admin`/`user`) and status (`active`/`inactive`) filters, create/edit/delete dialogs, and server guards preventing self-delete, self-demotion, self-deactivation, and removing the last active admin.
3. **Products & My Products**
   - Grid & table views with sequential product numbering (`#1`, `#2`, `#3`… across pages), KPI strip, debounced search, filters (`category`, `gender`, `status`, plus admin `ownerId` filter), sorting (**Newest first**, **Oldest first**, price low→high, price high→low, name A→Z), and pagination.
   - Dedicated **My products** view (`/products?mine=true`) that preserves navigation (`?from=mine`) through detail, edit, save, cancel, and delete actions.
   - Product details tailored for apparel/catalogue items: **Gender** (`Male` / `Female`), **Category** & **Material** dropdowns with custom entries, **INR (`₹`)** pricing stored as integer paise (`priceCents`), tags, and descriptions up to **1,000 characters**.
   - **Statuses & visibility:** strictly `active` (**Active**), `non_active` (**Non active**), and `archived` (**Archive**). Regular users only see `active` products in **Products** (non-owner direct fetches return `404`). Admins see all statuses, see every product's owner name & email, can filter by owner/status, and can manage any user's product.
   - Product Detail page keeps the header and image column fixed while only the right-side details panel scrolls, and includes a 1-click inline **Status** switcher for owners/admins.
4. **AI Image Enhancement (Cloudflare Workers AI)**
   - Upload-only multi-image studio supporting up to **10 JPG/JPEG/PNG images per product** (max **10 MB** per image, magic-byte verified) with per-image delete, a single **Primary** image rule, and one-by-one enhancement.
   - Powered by **Cloudflare Workers AI** (`@cf/black-forest-labs/flux-2-klein-4b`) via REST API.
   - Optional enhancement preset (`studio_lighting`, `clean_white_bg`, `lifestyle_upgrade`, `sharp_ecommerce`, or **Select** for none) and optional art-direction prompt (**Enter** to enhance, **Shift+Enter** for a new line). When a preset is selected, it is strictly followed even without a prompt; when unset, no preset is injected.
   - Includes an accessible **Before / After comparison slider** inside the studio editor before applying an enhanced image (Product Detail shows the primary/selected image and gallery thumbnails).
5. **AI Description Generation (Gemini `gemini-3.1-flash-lite`)**
   - **Create Description** studio tab generates English product descriptions (up to **1,000 characters**) and 3–5 suggested lowercase tags from the uploaded product image plus product details via `@google/genai` (`gemini-3.1-flash-lite`) structured JSON output.
   - Uses a clean, scannable layout (`Opening` → `Key Features` → `•` bullets → `Ideal For:`) rendered safely in React, while keeping phrasing flexible and original per product (`temperature: 0.9`, avoiding repetitive boilerplate).
   - Supports **Enter** to generate / **Shift+Enter** for a new line, switches dynamically between **Generate description** and **Regenerate description**, and requires clicking **Re-apply description** before replacing existing text.
6. **Multi-Language Translation (Microsoft Azure AI Translator v3.0)**
   - Translates product name and description and persists saved translations per product with language-switcher pills.
   - **Strictly restricted to 5 languages:** English (`en`), Gujarati (`gu`), Hindi (`hi`), Spanish (`es`), and French (`fr`).
   - Owners and admins can save/delete translations. Regular users can open **Quick translate** in **read-only** mode on other users' products to view translations without modifying them.
7. **Error Handling & Notifications**
   - Unified `{ error: { code, message, severity, fieldErrors? } }` JSON error envelope across all API routes paired exclusively with bottom-left color-coded `sonner` toast notifications (**red** for errors, **amber** for warnings, **green** for success).
   - AI image enhancement and description generation return concise, user-friendly messages without exposing internal model, vendor, or environment-variable names.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | Next.js `16.5.3` (App Router), React `19.3.1`, TypeScript, Tailwind CSS `v4`, shadcn/ui (Radix), Lucide Icons, `next-themes`, `react-hook-form`, `zod`, `@hookform/resolvers`, `sonner` |
| **Backend** | Node.js `v20+`, Express.js `4.21`, TypeScript (`tsx`), `helmet`, `cors`, `express-rate-limit`, `cookie-parser`, `bcryptjs`, `jsonwebtoken`, `zod` |
| **Database** | **MongoDB 8.0 + Mongoose**
| **Storage** | `multer` (`memoryStorage`) + `backend/src/services/storage.service.ts` (`local` disk under `backend/uploads/` by default; drop-in `@imagekit/nodejs` CDN switch for production) |
| **Third-Party APIs** | **Cloudflare Workers AI** (`@cf/black-forest-labs/flux-2-klein-4b` for image enhancement), **Google Gemini API** (`@google/genai`, `gemini-3.1-flash-lite` for description generation), **Microsoft Azure AI Translator v3.0** (REST) |
| **Testing** | `vitest`, `supertest`, `mongodb-memory-server` |

---

## Prerequisites

- **Node.js** `v20+` and `npm`
- **MongoDB 8.0** running locally (`mongod` on `127.0.0.1:27017`) **or** a MongoDB Atlas connection string
- *(Optional)* API keys to enable live third-party integrations:
  - `CLOUDFLARE_ACCOUNT_ID` & `CLOUDFLARE_API_TOKEN` — Cloudflare Workers AI (image enhancement; default model `@cf/black-forest-labs/flux-2-klein-4b`)
  - `GEMINI_API_KEY` — Google AI Studio key (description generation; set `GEMINI_TEXT_MODEL=gemini-3.1-flash-lite`)
  - `AZURE_TRANSLATOR_KEY` & `AZURE_TRANSLATOR_REGION` — Microsoft Azure AI Translator v3.0 (Free F0: 2M chars/month; optional `AZURE_TRANSLATOR_ENDPOINT` defaults to `https://api.cognitive.microsofttranslator.com`)

> **No API keys yet?** Authentication, user management, product CRUD, local image uploads, filters, and the UI work completely without them. Calling unconfigured AI/translation endpoints returns HTTP `503` with a warning toast instead of fake responses.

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

Copy the example templates (**never commit `.env` files**):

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
- `MONGODB_URI` — local MongoDB or Atlas URI (default: `mongodb://127.0.0.1:27017/catalogue_app`)
- `JWT_SECRET` — generate a strong 32+ character random string:
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```
- `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_IMAGE_MODEL` — *(optional)* enables image enhancement
- `GEMINI_API_KEY`, `GEMINI_TEXT_MODEL=gemini-3.1-flash-lite` — *(optional)* enables description generation
- `AZURE_TRANSLATOR_KEY`, `AZURE_TRANSLATOR_REGION` — *(optional)* enables translation (`en`, `gu`, `hi`, `es`, `fr`)

### 3. Ensure MongoDB is running

Start your local MongoDB 8.0 server (or point `MONGODB_URI` to MongoDB Atlas). Example on Windows if not running as a service:

```powershell
mkdir .mongodb-data -Force
& "C:\Program Files\MongoDB\Server\8.0\bin\mongod.exe" --dbpath .\.mongodb-data --bind_ip 127.0.0.1 --port 27017
```

### 4. Seed sample users & products

```bash
npm run seed
```

Configure seed accounts via `SEED_*` variables in `backend/.env` (git-ignored — **never commit real credentials**). Default **development-only** placeholder accounts if unset:

| Role | Email | Password |
| --- | --- | --- |
| **Admin** | `demo-admin@example.com` | `ChangeMeAdmin#2026` |
| **User (Editor)** | `demo-user@example.com` | `ChangeMeUser#2026` |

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

## Local Image Storage & ImageKit Switch

By default (`STORAGE_PROVIDER=local`), uploaded and enhanced images are stored on disk under `backend/uploads/` (git-ignored) and served at `http://localhost:5000/uploads/<filename>`, while MongoDB stores only URLs and storage metadata:

- `prod-<uuid>.<ext>` — uploaded product images
- `orig-<uuid>.<ext>` — original source images saved during enhancement
- `enh-<uuid>.<ext>` — AI-enhanced outputs

To switch to **ImageKit CDN** in production without changing code, set in `backend/.env`:

```env
STORAGE_PROVIDER=imagekit
IMAGEKIT_PUBLIC_KEY=your_public_key
IMAGEKIT_PRIVATE_KEY=your_private_key
IMAGEKIT_URL_ENDPOINT=https://ik.imagekit.io/your_id
IMAGEKIT_FOLDER=/catalogue-app
```

---

## REST API Reference

All errors use the unified JSON envelope: `{ "error": { "code", "message", "severity", "fieldErrors?" } }`.

| Group | Method & Path | Access | Description |
| --- | --- | --- | --- |
| **Root** | `GET /` | Public | API name, status, and health link |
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
| **Products** | `GET /api/products` | Auth | Filter (`search`, `category`, `gender`, `status`, `ownerId`, `mine`), sort (`newest`, `oldest`, `price_asc`, `price_desc`, `name_asc`), paginate + KPI stats |
| **Products** | `GET /api/products/categories` | Auth | Distinct categories |
| **Products** | `GET /api/products/:id` | Auth | Single product with saved translations (`404` if non-active and not owner/admin) |
| **Products** | `POST /api/products` | Auth | Create product (with up to 10 images) |
| **Products** | `PATCH /api/products/:id` | Owner/Admin | Update product & clean up replaced stored images |
| **Products** | `DELETE /api/products/:id` | Owner/Admin | Delete product & best-effort image cleanup |
| **Products** | `POST /api/products/:id/translations` | Owner/Admin | Save/upsert translation (`en`, `gu`, `hi`, `es`, `fr`) |
| **Products** | `DELETE /api/products/:id/translations/:lang` | Owner/Admin | Remove a saved translation |
| **Products** | `POST /api/products/upload-image` | Auth | Upload JPG/JPEG/PNG image (max 10 MB) via `storage.service.ts` |
| **AI** | `POST /api/integrations/enhance-image` | Auth | Upload-only image enhancement via Cloudflare Workers AI (`@cf/black-forest-labs/flux-2-klein-4b`) |
| **AI** | `POST /api/integrations/generate-description` | Auth | Generate structured description & tags via Gemini (`gemini-3.1-flash-lite`) |
| **Translate** | `POST /api/integrations/translate` | Auth | Translate text via Azure Translator v3.0 (`en`, `gu`, `hi`, `es`, `fr`) |

---

## Testing & Verification

```bash
# Backend automated tests (Vitest + Supertest + mongodb-memory-server — 5 files, 31 tests)
cd backend && npm test

# Type-checking (backend + frontend)
npm run typecheck

# Frontend lint
cd frontend && npm run lint

# Production builds (backend + frontend)
npm run build
```

---

## Implementation Note (What Was Built & Why)

Smart Catalogue is split into two clean TypeScript apps (`backend/` Express + Mongoose, `frontend/` Next.js App Router + Tailwind CSS + shadcn/ui) so each layer stays easy to run, test, and maintain. Authentication uses `HttpOnly` JWT cookies with per-request active-user and `tokenVersion` verification. Product prices are stored as integer paise (`priceCents`) to avoid floating-point errors, media uploads sit behind `storage.service.ts` (local disk by default, drop-in ImageKit CDN for production) with ownership provenance checks, and third-party services are cleanly decoupled: **Cloudflare Workers AI** (`@cf/black-forest-labs/flux-2-klein-4b`) for upload-only image enhancement, **Google Gemini** (`@google/genai`, `gemini-3.1-flash-lite`) for flexible image-aware product descriptions, and **Microsoft Azure AI Translator v3.0** for `en/gu/hi/es/fr` translation — all returning clear HTTP `503` warnings when unconfigured rather than fake fallbacks.

---

## Deployment Note (Cross-Domain Cookies)

Auth cookies use `SameSite=Lax` (ideal for `localhost:3000` ↔ `localhost:5000` or same-site subdomains like `app.example.com` ↔ `api.example.com`). If deploying frontend and backend on different root domains, place them behind a single reverse proxy or adjust cookie `sameSite` / `secure` settings accordingly.
