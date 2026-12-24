# Merry Christmas Patpat — 3D Interactive Sunflower & Lily Bouquet

A single-page mobile-ready 3D bouquet of **5 sunflowers, 5 smaller glowing lilies, snowy baby's breath, and arching ferns** in a dark matte Korean wrapper with a gold satin ribbon bow — plus a pure Python Matplotlib 3D version.

- **Tap the bouquet** → 4-stage bud-to-bloom animation → glowing 3D stardust particles form an arch above the bouquet reading **"Merry Christmas Patpat"**
- **Tap the wax-sealed envelope** centered below the bouquet → flips open into a Christmas letter card
- **Zero navigation bars** — one clean, magical page ready for mobile phones

## Files

- `web/` — Static site (`index.html`, `style.css`, `app.js`) ready to host directly on **GitHub Pages**
- `bouquet_matplotlib.py` — Pure Python + NumPy + Matplotlib 3D interactive click-to-bloom bouquet

## Customize the Christmas Letter

Open `web/index.html` and edit the text inside `<div class="letter-body">` and `<p class="letter-signoff">` before publishing.

## Host on GitHub Pages (Free Mobile HTTPS Link)

1. Create a new **public** GitHub repository (for example, `christmas-for-patpat`).
2. Push the contents of `web/` to the root of that repo:
   ```bash
   cd sunflower-lily-bouquet/web
   git init
   git add .
   git commit -m "Merry Christmas Patpat 3D bouquet"
   git branch -M main
   git remote add origin https://github.com/<your-username>/christmas-for-patpat.git
   git push -u origin main
   ```
3. On GitHub, open **Settings → Pages**:
   - **Source**: `Deploy from a branch`
   - **Branch**: `main` / `/ (root)` → click **Save**
4. After ~1 minute, your live mobile-friendly URL will be:
   `https://<your-username>.github.io/christmas-for-patpat/`

## Local Preview

- **Web preview**:
  ```bash
  python -m http.server 8765 -d web
  ```
- **Python Matplotlib 3D window**:
  ```bash
  python bouquet_matplotlib.py
  ```
# MerryChristmasPat
