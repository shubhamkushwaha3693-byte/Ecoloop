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
- Supabase Auth email/password sign-up and sign-in (when configured)
- Supabase-backed multi-device deposits, wallet history and verified-centre listing (when configured)
- Staff-only, one-time deposit verification and server-side sample reward redemption RPCs
- `supabase/schema.sql` database schema, RLS policies and RPC functions

## Supabase setup

1. Create a Supabase project.
2. Open SQL Editor and run the complete `supabase/schema.sql` file.
3. In Project Settings → API, copy the Project URL and publishable key (or legacy anon key) into `supabase/config.js`.
4. In Authentication → URL Configuration, add your local development URL and deployed site URL. Email confirmation settings depend on the chosen test flow.
5. Create a normal account. To assign staff access, find its UUID under Authentication → Users and run: `update public.profiles set role = 'staff' where id = 'YOUR-AUTH-USER-UUID';`
6. Add real collection centre records with `verified = true`; cloud mode displays verified centres only.

Do not use a service-role key in the frontend. RLS policies and server-side RPC functions enforce deposit approval and wallet updates.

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
- **Supabase setup is required:** create a Supabase project, run `supabase/schema.sql` in the SQL Editor, then add the Project URL and publishable key to `supabase/config.js`. The frontend uses only the publishable/anon key; never put a service-role/secret key in browser code. Until setup is complete, the app remains in local demo mode.
- **Staff permissions are manual:** create an account, then assign `profiles.role = 'staff'` from the Supabase SQL Editor using that user's Auth UUID. Never let a public sign-up form assign staff roles.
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
- Supabase Auth + PostgreSQL + RLS + RPC for authenticated multi-device data
- GitHub and Netlify for source control and hosting

## Before public deployment

- Replace all demo centres with verified facilities and documented material acceptance.
- Replace synthetic demo products with real, checked SKU/packaging records.
- Source carbon factors from defensible life-cycle assessment references and disclose boundaries.
- Connect Supabase, enable/review RLS, assign staff roles securely, and use a server-side verification function.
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
│   ├── config.js
│   └── schema.sql
├── .gitignore
└── README.md
```
