# ZULLI SCORES V1.1 — Real Football Data

## Project files
- `public/index.html` — app interface
- `netlify/functions/football.mjs` — server-side football API function
- `netlify.toml` — Netlify build configuration

## Important
Keep `FOOTBALL_API_KEY` in Netlify's Keys and secrets. Never place the API key in the HTML file or commit it to GitHub.

Deploy this repository through Netlify so the function is built and deployed with the site.

After deployment, test the function at:
`/.netlify/functions/football?type=live`

Supported `type` values: `live`, `today`, `upcoming`, and `finished`.

The app refreshes the live tab every 20 minutes to help conserve API requests. Your API plan's request limits still apply.
