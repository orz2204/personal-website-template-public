# Researcher OS

<div align="center">

[![Live Demo](https://img.shields.io/badge/Live-Demo-111827?style=for-the-badge&logo=cloudflare&logoColor=white)](https://orz2204cslab.dpdns.org/)
[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button.svg)](https://deploy.workers.cloudflare.com/?url=https://github.com/orz2204/personal-website-template)

![React 19](https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?style=flat-square&logo=cloudflare&logoColor=white)
![D1 Database](https://img.shields.io/badge/D1-Database-F38020?style=flat-square&logo=sqlite&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)

</div>

A personal desktop-style workspace built with React, TypeScript, and Vite. It includes a Cloudflare Worker backend with D1 for persistent workspace data.
Example website from this source: https://orz2204cslab.dpdns.org/

<p align="center">
  <img src="./researcher-os-demo.gif" alt="Researcher OS demo showing the desktop, Command Palette, and applications" width="100%">
</p>

<p align="center">
  <a href="https://orz2204cslab.dpdns.org/">Open Live Demo</a>
</p>

## Highlights

| Area | What it provides |
| --- | --- |
| **Zero-bloat Desktop Environment** | Glassmorphic application windows, a flip clock, an auto-hiding dock, multi-window tiling, Command Palette (`Ctrl+K`), and Light/Dark appearance. |
| **Research & Academic Tools** | Topic-based RSS reader, Markdown editor with LaTeX math, notebooks, task tracking, goals, achievements, and profile pages. |
| **Edge-Native Architecture** | Runs on **Cloudflare Workers + D1 SQLite** with edge delivery, persistent APIs, and no traditional server to manage. |

This public copy does not bundle audio tracks or wallpaper videos. Add only media that you own or are licensed to redistribute. The music widget displays a notice when no local audio is included.

## Requirements

- Node.js 22 or newer
- npm

## Local development

```powershell
npm ci
Copy-Item .dev.vars.example .dev.vars
npm run admin:setup
npm run dev
```

Keep `.dev.vars` private. It is ignored by Git. Never commit administrator PINs, hashes, salts, API tokens, or other credentials.

## Checks

```powershell
npm run check
```

## Database

Apply the migrations to the local D1 database:

```powershell
npx wrangler d1 migrations apply researcher-os --local --config wrangler.jsonc
```

## Cloudflare deployment

Before deploying, create your own D1 database and replace `replace-with-your-d1-database-id` in `wrangler.jsonc` and `cloudflare.config.ts`. Set your own Worker secrets; do not reuse credentials from another deployment.

```powershell
npm run admin:setup
npx wrangler secret put ADMIN_PIN_HASH
npx wrangler secret put PIN_SALT
npx wrangler secret put SESSION_TTL_SECONDS
npm run deploy
```

The Worker backend requires Cloudflare Workers and D1; GitHub Pages alone cannot host the API.

## Push to GitHub

Create an empty repository on GitHub, then run these commands from this folder:

```powershell
git init -b main
git add .
git commit -m "Initial public release"
git remote add origin https://github.com/<your-account>/<your-repository>.git
git push -u origin main
```

## Dependencies and media

Installable dependencies are declared in `package.json` and locked in `package-lock.json`; their authors retain their respective licenses. This project does not include third-party audio or video files.

## License

This project's original source code is licensed under the MIT License. See [LICENSE](./LICENSE).
