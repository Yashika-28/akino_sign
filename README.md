<div align="center">

<img src="public/brand/akino-icon.png" alt="Akino Ink logo" width="88" />

# Akino Ink — PDF Sign & Stamp

**An Akino Engineering Product** — sign, stamp, and export print-ready PDFs directly in your browser.  
100% client-side, vector-preserving, and built to feel native on both desktop and phone.

[**Launch Live App → akinosign.vercel.app**](https://akinosign.vercel.app/)

<br />

[![Live Demo](https://img.shields.io/badge/Live%20App-akinosign.vercel.app-18382b?style=for-the-badge&logo=vercel&logoColor=white)](https://akinosign.vercel.app/)
[![React](https://img.shields.io/badge/React-19-20232a?style=for-the-badge&logo=react&logoColor=61dafb)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178c6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6-646cff?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)

![Privacy](https://img.shields.io/badge/Privacy-100%25%20Local%20%2F%20No%20Uploads-214a39?style=flat-square&logo=shield&logoColor=white)
![PDF.js](https://img.shields.io/badge/Renderer-PDF.js%204.10-ec901d?style=flat-square)
![pdf-lib](https://img.shields.io/badge/Exporter-pdf--lib%201.17-b88b2e?style=flat-square)
![Mobile Ready](https://img.shields.io/badge/Mobile-Pinch%20Zoom%20%26%20Touch%20Ready-18382b?style=flat-square)

</div>

---

## Highlights

- **Vector-preserving PDF export** — Powered by `pdf-lib`; original text, fonts, page rotations, CropBoxes, and resolution stay untouched.
- **Crisp offline rendering** — Bundles the `pdfjs-dist` worker locally with atomic offscreen canvas blitting for zero flicker during zoom.
- **Built-in stock library** — Ready-to-use Akino signatures and official company stamp served from `public/stock/`.
- **Custom image uploads with auto-clean** — Add PNG, JPG, WebP, or SVG signatures/stamps and automatically strip white paper backgrounds. Saved locally in `localStorage`.
- **Precision placement** — Drag, aspect-locked corner resize, rotate with magnetic cardinal snapping (`0°`, `±90°`, `180°`), opacity control, layer ordering, duplicate, and **Apply to all pages**.
- **Full undo / redo** — Up to 50 history steps (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`, `Ctrl/Cmd+Y`), plus arrow-key nudging (`Shift` for larger steps) and `Delete`/`Backspace`.
- **Mobile-first touch controls** — Built specifically for comfortable phone editing without losing screen space.

---

## Controls & Gestures

| Action | Desktop | Mobile / Touch |
| --- | --- | --- |
| **Zoom PDF in / out** | Toolbar `−` / `+` (`20%` – `300%`) | 2-finger pinch anywhere on the PDF page, or `−` / `+` |
| **Fit page / width** | Fit button or click zoom readout | Fit button toggles **Fit full page** ↔ **Fit width** |
| **Move sign or stamp** | Drag with mouse or Arrow keys | 1-thumb drag |
| **Resize sign or stamp** | Drag any corner dot | **2-thumb pinch** (locked aspect ratio) or corner dots |
| **Rotate sign or stamp** | Drag top rotate handle (`Shift` disables snap) | Deliberate **2-thumb twist** (`>10°`) or rotate handle |
| **Open stock library** | Always-visible left sidebar | Collapsible bottom bar → slide-up drawer (auto-hides on place) |
| **Edit selected item** | Floating bottom toolbar | Docked single-row bar with sticky **Done** button |

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **UI & State** | React 19, TypeScript 5.7 |
| **Build Tool** | Vite 6 |
| **PDF Preview** | `pdfjs-dist` `4.10` (bundled local worker) |
| **PDF Export** | `pdf-lib` `1.17` |
| **Icons** | `lucide-react` |
| **Hosting** | [Vercel](https://akinosign.vercel.app/) |

---

## Project Structure

```text
akino_sign/
├── public/
│   ├── brand/                # Akino Ink app icons & logo
│   └── stock/
│       ├── manifest.json     # Registers permanent stock signatures & stamps
│       ├── signatures/       # Stock signature images
│       └── stamps/           # Stock stamp images
├── src/
│   ├── components/
│   │   ├── AssetSidebar.tsx      # Desktop sidebar & collapsible mobile drawer
│   │   ├── EmptyDropzone.tsx     # Landing / PDF upload card
│   │   ├── Header.tsx            # Top bar, doc info, undo/redo, zoom, export
│   │   ├── OverlayItem.tsx       # Drag, corner resize, rotate & 2-thumb pinch
│   │   ├── PageThumbnails.tsx    # Multi-page thumbnail rail
│   │   ├── PdfPageCanvas.tsx     # PDF sheet canvas + overlay layer
│   │   ├── SelectionToolbar.tsx  # Opacity, angle, layering, duplicate, delete
│   │   └── SplashScreen.tsx      # Animated startup splash
│   ├── hooks/
│   │   └── usePdfPinchZoom.ts    # GPU-accelerated 2-finger PDF pinch zoom
│   ├── styles/
│   │   └── app.css               # Design tokens & responsive mobile styles
│   ├── utils/
│   │   ├── imageUtils.ts         # Background removal & image optimization
│   │   └── pdfEngine.ts          # PDF.js loader/renderer & pdf-lib exporter
│   ├── App.tsx
│   ├── main.tsx
│   └── types.ts
├── index.html
├── vercel.json
└── vite.config.ts
```

---

## Run Locally

```bash
npm install
npm run dev
```

Build and preview the production bundle:

```bash
npm run build
npm run preview
```

---

## Adding Your Own Stock Signatures & Stamps

### 1. Permanent stock library (committed to repo)
1. Place images (`.png`, `.jpg`, `.webp`, or `.svg`) inside `public/stock/signatures/` or `public/stock/stamps/`.
2. Register them in [`public/stock/manifest.json`](public/stock/manifest.json):
   ```json
   {
     "signatures": [
       {
         "id": "my-sig",
         "name": "My Signature",
         "file": "/stock/signatures/my-signature.png",
         "defaultWidth": 170
       }
     ],
     "stamps": [
       {
         "id": "my-stamp",
         "name": "Company Stamp",
         "file": "/stock/stamps/my-stamp.png",
         "defaultWidth": 140
       }
     ]
   }
   ```
3. Push to GitHub — Vercel redeploys automatically.

### 2. Quick upload inside the app
- Click **Add signature image** / **Add stamp image** (or **Add** on mobile).
- Keep **Remove white background** enabled to automatically turn photographed signatures on paper into crisp transparent overlays.
- Custom uploads stay stored locally in your browser via `localStorage`.

---

## Deploy to Vercel

1. Push the repository to GitHub (ensure `public/` is tracked — it is **not** in `.gitignore`).
2. Import the repo at [vercel.com](https://vercel.com) → **Add New → Project**.
3. Vercel automatically picks up [`vercel.json`](vercel.json):
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Click **Deploy**.

> **Security note:** If the repository or live URL is public, anyone who knows the direct file path can access `/stock/signatures/...`. For internal-only use, keep the GitHub repository **private** and enable **Vercel Deployment Protection** (password or team login) in your project settings.

---

## Privacy

Every step — loading, rendering, cleaning uploaded images, placing overlays, and exporting the signed PDF — happens **100% locally in your browser**. Your documents are never uploaded to any server.

---

<div align="center">

Built for **Akino Engineering** · [akinosign.vercel.app](https://akinosign.vercel.app/)

</div>
