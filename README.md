# Mehni

A Saudi career platform for building, analyzing, and tailoring CVs, with career-path recommendations and AI-powered mock interviews.

## Features

- **CV Builder** — multiple templates, professional layouts, PDF export
- **ATS Analysis & Scoring** — weakness detection and improvement suggestions
- **Career Paths** — recommendations based on background and skills
- **Job Matching** — compare a CV against a job description and tailor it to fit
- **Mock Interviews** — interactive HR and technical question practice
- **Admin Dashboard** — user management, settings, analytics, subscription plans
- **Bilingual** — Arabic + English

## Tech Stack

- **Framework**: Next.js 16 (App Router) + React 19
- **Language**: TypeScript
- **Styling**: Tailwind CSS 4 + shadcn/ui
- **Database**: PostgreSQL (Supabase) + Prisma
- **Auth**: NextAuth + Clerk
- **AI**: Anthropic Claude + Google Gemini
- **Payments**: Telr
- **Hosting**: Vercel + Supabase

## Getting Started

### Requirements

- Node.js 20+
- Supabase account (database)
- API keys: Claude, Gemini, Clerk

### Setup

```bash
git clone https://github.com/Wholorp/mehni-platform.git
cd mehni-platform

npm install

cp .env.example .env
# fill in the values

npx prisma generate
npx prisma db push

npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Environment Variables

See `.env.example` for the full list. Key ones:

- `DATABASE_URL`, `DIRECT_URL` — Postgres connection
- `NEXTAUTH_URL`, `AUTH_SECRET`
- Claude / Gemini API keys
- Supabase storage keys

## Project Structure

```
src/
  app/              Next.js pages + API routes
  components/       UI components
  services/         Business logic (parsing, scoring, tailoring...)
  lib/              Shared utilities (auth, db, AI clients)
prisma/
  schema.prisma     Database schema
scripts/            Admin scripts
```

## Scripts

```bash
npm run dev        development server
npm run build      production build
npm run start      run production build
npm run lint       lint code
```
