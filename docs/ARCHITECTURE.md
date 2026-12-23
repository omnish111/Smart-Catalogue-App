# Architecture & Technical Decisions

This document explains **what was built and why** for the Product Catalogue App.

## 1. Stack Overview

| Layer | Technology | Rationale |
| --- | --- | --- |
| **Frontend** | Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui, Lucide Icons, `next-themes` | Strong typing, clean route protection, accessible component primitives, responsive light/dark UI. |
| **Forms & UX Feedback** | `react-hook-form`, `zod`, `@hookform/resolvers`, `sonner` | Schema-driven validation on client and server; clear bottom-left color-coded toasts (red error, amber warning, green success). |
| **Backend** | Node.js (v20+), Express.js, TypeScript (`tsx`) | Transparent REST API, easy for reviewers to inspect and run independently from Next.js. |
| **Database** | MongoDB 8.0 + Mongoose *(sole DB, no Docker)* | Matches product catalogue documents (flexible `image` metadata and `translations[]` array) with native local or Atlas setup. |
| **Auth & Security** | `jsonwebtoken` (HttpOnly cookies), `bcryptjs`, `cookie-parser`, `helmet`, `cors`, `express-rate-limit` | Reduces XSS token theft compared to `localStorage`; enforces server-side RBAC and rate limits. |
| **Storage** | `multer` (`memoryStorage`) + `storage.service.ts` (`local` / `@imagekit/nodejs`) | Zero external account required locally (`backend/uploads/`); flipping `STORAGE_PROVIDER=imagekit` switches to CDN storage in production without changing callers. |
| **Testing** | `vitest`, `supertest`, `mongodb-memory-server` | Fast, repeatable API and service tests that never touch the dev/prod database or consume paid API credits. |

## 2. Third-Party APIs (2 API Keys Required)

1. **Product Image Generation & Enhancement — Gemini Image API (`@google/genai`)**
   - Default model: `gemini-nano-banana-2.1` (override via `GEMINI_IMAGE_MODEL`, e.g. `gemini-3.1-flash-image`).
   - Uses `responseModalities: ["IMAGE"]` with two modes: enhancing an uploaded/URL image using preset prompts (`studio_lighting`, `clean_white_bg`, `lifestyle_upgrade`, `sharp_ecommerce`) or generating a new studio product photo from a prompt.
2. **Product Description Generation — Gemini Text API (`@google/genai`)**
   - Default model: `gemini-3.8-flash` (override via `GEMINI_TEXT_MODEL`).
   - Uses `responseMimeType: "application/json"` with `responseJsonSchema` and post-response Zod validation to return `{ description, suggestedTags }`.
3. **Product Text Translation — Microsoft Azure AI Translator Text API v3.0**
   - Calls `POST {AZURE_TRANSLATOR_ENDPOINT}/translate?api-version=3.0&to={lang}` (default global endpoint `https://api.cognitive.microsofttranslator.com`) via native Node `fetch` with `Ocp-Apim-Subscription-Key` and optional `Ocp-Apim-Subscription-Region` headers.
   - Strictly restricted to **English (`en`)**, **Gujarati (`gu`)**, **Hindi (`hi`)**, **Spanish (`es`)**, and **French (`fr`)** on both backend (Zod enum) and frontend.

## 3. Key Engineering Decisions

- **No silent fake fallbacks:** Missing API keys (`GEMINI_API_KEY`, `AZURE_TRANSLATOR_KEY`) or missing ImageKit credentials when `STORAGE_PROVIDER=imagekit` return HTTP `503` with `severity: "warning"` naming the required env var.
- **Unified error envelope:** Every backend error returns `{ error: { code, message, severity, fieldErrors? } }` with brief, professional messages and no leaked stack traces or secrets. Unknown `/api/*` paths return JSON `404`.
- **Integer money (`priceCents`):** Prices are stored as non-negative integer cents in MongoDB to prevent floating-point rounding bugs; formatted cleanly on the client.
- **Strict auth & ownership guards:**
  - Self-registration always assigns `role: "user"`.
  - Every authenticated request checks MongoDB so deleted or deactivated (`isActive: false`) users lose access immediately.
  - Admin user management blocks self-delete, self-demotion, self-deactivation, and removing the last remaining admin.
  - Admins can edit/delete any product; regular users can edit/delete only products they created.
- **SSRF & upload safety:**
  - Remote image URLs passed to image enhancement are validated against protocol, `localhost`, loopback, link-local, and RFC1918 private IPs, with a 5 MB response cap.
  - Uploaded images are MIME-checked (`image/jpeg`, `image/png`, `image/webp`), capped at 5 MB, stored with `crypto.randomUUID()` names, and path-checked before deletion.

## 4. Storage Switch (Local → ImageKit)

Set in `backend/.env`:

```env
STORAGE_PROVIDER=imagekit
IMAGEKIT_PUBLIC_KEY=...
IMAGEKIT_PRIVATE_KEY=...
IMAGEKIT_URL_ENDPOINT=https://ik.imagekit.io/your_id
```

No route, controller, or frontend changes are required.
