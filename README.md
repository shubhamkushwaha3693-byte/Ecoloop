# EcoLoop — Scan. Recycle. Earn.

A browser-based hackathon prototype for ENIGMA 2.0 problem statement EN2-48: Barcode-Scan Packaging Sustainability & Recyclability Scorer.

## What is included

- Consumer dashboard and staff verification workspace
- Product barcode scanning using `@zxing/browser`
- Manual barcode entry and six illustrative local demo products
- Open Food Facts product lookup fallback
- Packaging material guidance and transparent data-confidence labels
- Illustrative packaging carbon estimate for local sample products only
- Leaflet map with clearly labelled sample collection-point coordinates
- Deposit bag and one-time QR pass generation
- Staff QR scanning/manual token lookup and deposit approval
- Demo points wallet, history and sample reward redemption
- `supabase/schema.sql` is an optional future-backend scaffold; it is not needed for this mentor demo

## Mentor demo mode

**No database or Supabase project is required to demonstrate the current MVP.** The app uses browser `localStorage` for the demo profile, deposit bag, one-time deposit records and rewards wallet. Consumer and staff flows must be shown in the same browser/device. This is intentional for a low-setup hackathon prototype, not a production deployment.

The `supabase/schema.sql` file is retained only as a possible future backend foundation. The current frontend does not load Supabase or require API keys.

## Run locally

1. Extract the project folder.
2. Open the `EcoLoop` folder in Visual Studio Code.
3. Install/open the VS Code **Live Server** extension.
4. Right-click `index.html` and choose **Open with Live Server**.
5. Allow camera access when the browser asks.

Do not open `index.html` using `file://`. Use Live Server (`http://127.0.0.1:5500`) or HTTPS hosting. Camera access requires a secure context and user permission.

## Demo flow

1. Open **Scan product**.
2. Click one of the six **Try a demo product** chips, or scan/enter its barcode:
   - `8900000000012` — Demo PET Water Bottle
   - `8900000000029` — Demo HDPE Cleaning Bottle
   - `8900000000036` — Demo Paper Carton
   - `8900000000043` — Demo Aluminium Can
   - `8900000000050` — Demo Snack Pouch (multilayer)
   - `8900000000067` — Demo Glass Jar
3. Click **Add to deposit bag**, then **Create one-time deposit pass**.
4. Open **Centre staff** in the same browser. Scan the QR using the camera or copy/paste its token.
5. Choose the accepted material, enter an actual demo weight, and approve.
6. Open **Rewards wallet** to see the demo points transaction.

## Important demo limitations

- **Local-only workflow:** profile, deposits, wallet and points are stored in this browser's `localStorage`. The consumer and staff views must run in the same browser/device for this demo. Different devices do not share localStorage.
- **No database in this demo:** data is stored locally in the browser using `localStorage`. It will not sync between different devices or browsers. Supabase is an optional future step, not part of the mentor demo.
- **Collection points are fake sample pins:** they are illustrative Jaipur-area coordinates only, not real verified recycling centres. Do not navigate to them or tell users they accept material.
- **Product catalogue entries are synthetic demo products:** their barcode numbers and packaging profiles are only for testing the prototype, not real FMCG SKUs.
- **Carbon factors and CO₂e values are illustrative demonstration assumptions:** not an LCA result, verified emissions reduction, or environmental claim. Replace them with sourced life-cycle factors before public use.
- **Recyclability indicators are educational heuristics:** acceptance depends on local collection and processing capacity. The score is not a certification.
- **Rewards are sample points/coupons:** they have no cash value and no real brand or collection-centre partner is represented.
- External CDN libraries, Open Food Facts and OpenStreetMap tiles require internet access. Third-party services have their own availability, rate limits and usage policies.

## Technology

- HTML, CSS, Vanilla JavaScript
- ZXing Browser for barcode/QR decoding
- Open Food Facts API v3 for supplementary product records
- Leaflet + OpenStreetMap for the demo map
- QRCode.js for deposit QR rendering
- Browser localStorage for the single-device demo flow; optional SQL scaffold retained for future Supabase work
- GitHub and Netlify for source control and hosting

## Before public deployment

- Replace all demo centres with verified facilities and documented material acceptance.
- Replace synthetic demo products with real, checked SKU/packaging records.
- Source carbon factors from defensible life-cycle assessment references and disclose boundaries.
- For a future production version, connect a backend, enable/review RLS, assign staff roles securely, and verify deposits server-side.
- Test QR replay, invalid weights, duplicate approvals, permissions, API failures and mobile camera behaviour.
- Review Open Food Facts attribution/API rules and OpenStreetMap tile usage policy.

## Repository structure

```text
EcoLoop/
├── index.html
├── style.css
├── app.js
├── data/
│   ├── products.json
│   └── centres.json
├── supabase/
│   └── schema.sql
├── .gitignore
└── README.md
```
