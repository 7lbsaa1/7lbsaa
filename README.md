# موقع حلبسة — 7LBSAA hub

The hub page that links to every 7lbsaa site. Static HTML/CSS/JS, no build step.

- Official home: **https://7lbsaa.vercel.app/**
- The old GitHub Pages URL (`https://7lbsaa1.github.io/7lbsaa/`) redirects to it.

## What is in here

| Path | What it is |
| --- | --- |
| `index.html` | The hub: header, five site cards, the pushpin tear footer. |
| `contact-us.html` | Contact form (name, email, subject, message) that writes to Supabase. |
| `repcntact.html` | Messages inbox. Sign-in required; not linked from the site and not indexed. |
| `404.html` | Ghost 404. Self-contained on purpose: it has to render at any path. |
| `assets/css/site.css` | Hub styles (the original sheet, plus the sky toggle and the card glow). |
| `assets/css/footer.css` | The pushpin tear footer. |
| `assets/css/pages.css` | 404, contact form and inbox styles. |
| `assets/js/theme-boot.js` | Sets light/dark before the first paint, so nothing flashes. |
| `assets/js/site.js` | Theme switch, scroll reveal, cursor glow. |
| `assets/js/footer.js` | The footer: tear maths, opening sequence, pin, live clock. |
| `assets/js/config.js` | Supabase URL + anon key (public by design). |
| `assets/js/contact.js`, `assets/js/admin.js` | Form submit, and the signed-in inbox. |
| `assets/img/` | WebP images. Card art ships at 600w and 1200w. |
| `supabase/migrations/` | The database schema, row level security included. |
| `vercel.json` | Security headers and the per-page CSP. |

## Images

Every image the page shows is WebP now: card art, the logo, the four social icons,
the background and the favicon. Card art is offered at 600w and 1200w so a phone
does not download the 1200 one. The original JPEG/PNG files are still in the
repo for reference but nothing on the page points at them.

## Security

- The public pages send a strict CSP (`default-src 'none'`, own scripts and styles
  only). `404.html` carries its own inline style and script, allowed by hash.
- The contact form posts with the **anon** key. Row level security lets that key
  insert a row and nothing else: no select, no update, no delete.
- `repcntact.html` signs in with a Supabase email/password account. Reads and
  writes carry that user's token, and the policies only answer the owner's email.
  Public sign-ups are turned off on the project, so nobody can make an account.
- No service key, no secrets, nothing in the frontend that grants more than
  "write one message".

## Deploying

Vercel: import this repo, framework "Other", no build command, output directory
`.` (the repo root). The headers in `vercel.json` come with it.

GitHub Pages: serve from `main` / root. The page there redirects to Vercel; the
redirect only fires on `7lbsaa1.github.io/7lbsaa/...`, so a test repo is untouched.

## Supabase

One project for the hub. Run `supabase/migrations/0001_contact_messages.sql` in
the SQL editor, put the project URL and anon key in `assets/js/config.js`, then
replace `SUPABASE_REF` in `vercel.json` with the project ref so the CSP allows it.
