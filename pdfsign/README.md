# Akino Ink — PDF Sign & Stamp

**An Akino Engineering Product.** A fast, 100% client-side web app for placing Akino signatures and the official company stamp onto any PDF and exporting the signed document.

## Run Locally

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

## Deploy to GitHub & Vercel

1. Push this repository to GitHub (make sure `public/` is included — it is **not** ignored by `.gitignore`):
   ```bash
   git init
   git add .
   git commit -m "Initial Akino Ink app"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```
2. Go to [vercel.com](https://vercel.com), click **Add New → Project**, and import your GitHub repo.
3. Vercel automatically detects Vite using [vercel.json](vercel.json):
   - Build command: `npm run build`
   - Output directory: `dist`
4. Click **Deploy**.

### Do stock images work on Vercel?
Yes — all files in `public/stock/` and `public/brand/` are automatically copied into `dist/` during `npm run build` and served directly from your Vercel domain (`/stock/...`, `/brand/...`). No external image links are needed.

> **Security note:** If your GitHub repo or Vercel URL is public, anyone who knows the direct URL could view `/stock/signatures/...`. For internal-only use, keep the GitHub repository **private** and enable **Vercel Deployment Protection** (password or team login) in your Vercel project settings.

## Adding Your Own Stock Signatures & Stamps

1. **Permanent Stock Library:**
   - Put signature images (`.png`, `.jpg`, `.webp`, or `.svg`) inside `public/stock/signatures/`
   - Put stamp images inside `public/stock/stamps/`
   - Register them in [manifest.json](public/stock/manifest.json)
   - Push to GitHub and Vercel will redeploy automatically.

2. **Quick Upload Inside the App:**
   - Use **Add signature image** or **Add stamp image** in the left sidebar.
   - Leave **Remove white background** toggled ON to strip white paper backgrounds automatically.
   - Uploaded images persist locally in that browser (`localStorage`).

## Privacy

Everything runs locally in the browser using `pdfjs-dist` for crisp rendering and `pdf-lib` for vector-preserving PDF export. Original PDF text and quality remain intact, and uploaded PDFs never leave your device.
