# daniyalzia.co.uk

Personal portfolio and project hub.

## Overview

The site at [daniyalzia.co.uk](https://daniyalzia.co.uk): every project, a page for each one, and a timeline of how they came together. Built with Next.js and Tailwind CSS.

## Stack

- **Next.js 16** — App Router
- **Tailwind CSS v4**
- **Framer Motion** — scroll-driven animations
- **Canvas** — the flowing-line hero background

## Pages

- **Home** (`/`) — hero, projects, about and contact
- **Projects** (`/projects/<name>`) — a page per project, all from `lib/projects.js`
- **Timeline** (`/timeline`) — every launch in order, from `lib/timeline.js`
- **Privacy** and **Terms** (`/privacy`, `/terms`)
- **Client previews** (`clientpreview/`) — a small separate service that puts a password on unfinished client sites

## Running locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Build

```bash
npm run build
npm start
```

## Licence

The code is [MIT](LICENSE). Some things in the repo belong to others and aren't covered by it: the Yu-Gi-Oh!,
Minecraft, watch photo and dragon icon content in the screenshots, the GitHub and LinkedIn logos, and two Lucide
icons (ISC). [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) lists each one with its terms.
