<p align="center">
  <img src="https://i.ibb.co/jvt7B2Cy/toolz-glass-icon-dark-bg.png" width="160" alt="Toolz Logo" />
</p>

<h1 align="center">Toolz — Official Website</h1>

<p align="center">
  <strong>The official web home for Toolz · Built with Vite + React + TypeScript</strong>
</p>

<p align="center">
  <a href="https://vitejs.dev"><img src="https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite" /></a>
  <a href="https://react.dev"><img src="https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=61DAFB" alt="React" /></a>
  <a href="https://www.typescriptlang.org"><img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" /></a>
  <a href="https://tailwindcss.com"><img src="https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" /></a>
  <a href="https://www.framer.com/motion"><img src="https://img.shields.io/badge/Framer_Motion-EF0081?style=flat-square&logo=framer&logoColor=white" alt="Framer Motion" /></a>
  <a href="https://vercel.com"><img src="https://img.shields.io/badge/Vercel-000000?style=flat-square&logo=vercel&logoColor=white" alt="Vercel" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-blue?style=flat-square" alt="License: GPL-3.0" /></a>
</p>

<p align="center">
  <a href="https://toolz-app.vercel.app">🌐 Live Site</a> &nbsp;·&nbsp;
  <a href="https://github.com/freroxx/toolz">📱 Main App Repo</a> &nbsp;·&nbsp;
  <a href="https://discord.gg/aAswRUerwh">💬 Discord Server</a> &nbsp;·&nbsp;
  <a href="CONTRIBUTING.md">🤝 Contributing</a> &nbsp;·&nbsp;
  <a href="SECURITY.md">🔒 Security</a> &nbsp;·&nbsp;
  <a href="ACCESSIBILITY.md">♿ Accessibility</a>
</p>

---

## ✨ Key Features

| Feature | Description |
|---|---|
| 📊 **Live Download Counter** | Real-time aggregation of total downloads across all GitHub releases |
| 📲 **Dynamic Download Dialog** | Architecture-aware (ABI) detection to guide users to the correct APK |
| 🎨 **Expressive M3 Design** | Material 3 design tokens, dynamic containers, surface elevations & adaptive layouts |
| 🧩 **Module Showcase** | Interactive presentation of the 50+ precision instruments in Toolz |
| 📰 **News & Changelog** | Curated news feed, release notes, and version announcements |
| 🔍 **Spec Page** | Device specification lookup powered by GSMArena integration |

---

## 🛠️ Tech Stack

- **Framework** — [Vite](https://vitejs.dev) + [React](https://react.dev) + [TypeScript](https://www.typescriptlang.org)
- **Styling** — [Tailwind CSS](https://tailwindcss.com) with Material 3 Expressive tokens
- **Motion** — [Framer Motion](https://www.framer.com/motion) (with reduced-motion support)
- **Icons** — [Lucide React](https://lucide.dev)
- **Deployment & Edge Functions** — [Vercel](https://vercel.com)

---

## 🚀 Getting Started

### Prerequisites

- [Node.js](https://nodejs.org) v18+
- npm

### Installation & Development

```bash
# Clone the repository
git clone https://github.com/freroxx/toolz-website.git
cd toolz-website

# Install dependencies
npm install

# Start the development server
npm run dev
```

The local development server runs at `http://localhost:5173`.

### App manifest sync

Tool catalog data, legal docs, all markdown docs from the app repo, logo, and curated screenshots sync from the Toolz app repo into `src/generated/` and `public/app/`:

```bash
bun run sync:app    # sync from ../toolz locally, or from GitHub in CI
bun run sync:check  # fail if committed generated files drift from the app repo
```

Markdown docs land in `src/generated/docs.json` (served at `/docs`): project docs (README, PRIVACY, SECURITY, ACCESSIBILITY, CONTRIBUTING, CODE_OF_CONDUCT) plus every other root `*.md` and `docs/*.md` as feature docs. Hidden dotfiles are excluded, and on a slug collision the root file wins over `docs/`. Curated screenshots in `public/app/shots/` come from the app repo's fastlane screenshots (5, 7, 10, 16, 17, 18) and are resized to 540px wide when ImageMagick or ffmpeg is available, otherwise copied as-is (an oversized copied original is regenerated on a later sync once a resizer exists).

### Build & Production Preview

```bash
# Production bundle
npm run build

# Preview build locally
npm run preview
```

---

## ⚖️ Legal & Disclaimers

1. **Warranty Disclaimer**: This website and its source code are distributed under the **GNU General Public License v3.0**, "as is" and without warranty of any kind.
2. **Third-Party Trademarks**: All trademarks, logos, and brand names mentioned or displayed on this website (including Android, Google, GitHub, Vercel, GSMArena, and others) are the property of their respective owners. Their presence is purely for descriptive, technical, and informational purposes, and does not signify endorsement, sponsorship, or affiliation.
3. **External Links**: Links pointing to external repositories, third-party sites, or data feeds are provided solely for user convenience. Toolz does not control or assume responsibility for third-party content.

---

## 📄 License & Community

Distributed under the **GNU General Public License v3.0**. See [`LICENSE`](LICENSE) for full legal text.

- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Contributing Guidelines](CONTRIBUTING.md)
- [Security Policy](SECURITY.md)
- [Accessibility Statement](ACCESSIBILITY.md)

---

<p align="center">
  <img src="https://i.ibb.co/jvt7B2Cy/toolz-glass-icon-dark-bg.png" width="48" alt="Toolz Logo" /><br/>
  <sub>Part of the <a href="https://github.com/freroxx/toolz"><strong>Toolz Suite</strong></a> · Built with ❤️ by <a href="https://github.com/freroxx">freroxx</a></sub>
</p>
