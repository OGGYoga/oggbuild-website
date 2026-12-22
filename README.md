# OGG Decorating & Building — oggbuild.co.uk
Source reconstructed from the approved draft, with the original company banner. The only public asset root is `public/`. 

## Cloudflare Pages deployment from GitHub
1. Create a **private separate repository** called `oggbuild-website`. Unzip this package and commit its contents (not the ZIP).
2. In the existing Cloudflare account: Workers & Pages → Create application → Pages → Import an existing Git repository. Authorise only the new repo.
3. Production branch: `main`; framework: None; build command: `exit 0`; output directory: `public`; root directory: repo root.
4. Confirm the preview. The form intentionally remains disabled until configured. Use contact phone/email as fallback.
5. For apex domain, add only **oggbuild.co.uk** as a Cloudflare Free zone, copy the two assigned nameservers to the domain at Porkbun, wait for active status, then add the custom domain under Pages. Do not change the OGG Yoga zone or domain. Add www if required and redirect to the apex.

## Enquiry form configuration
- Configure Resend to verify a sender domain or sending subdomain for OGG Build. Keep OGG Yoga's project/keys separate. Create a restricted sending API key.
- Create a managed Cloudflare Turnstile widget for the Pages preview hostname (production preview, not transient branch URLs) and `oggbuild.co.uk` / `www.oggbuild.co.uk`.
- Set the following variables under Pages → Settings → Variables and Secrets, then redeploy. Use encrypted secrets for the two secret values; never commit them to GitHub or paste them into chat.
  - `RESEND_API_KEY` (secret)
  - `TURNSTILE_SECRET_KEY` (secret)
  - `TURNSTILE_SITE_KEY` (public)
  - `ENQUIRY_FROM`: verified sender (e.g., OGG Build <enquiries@oggbuild.co.uk> only after sender verification)
  - `ENQUIRY_TO`: oggbuild@gmail.com
  - `ENQUIRY_HOSTS`: exact comma-separated approved hostnames e.g. oggbuild-website.pages.dev,oggbuild.co.uk,www.oggbuild.co.uk (substitute actual Pages hostname)
- Form accepts 3 JPG/PNG/WebP/PDF files (2 MiB each), validates basic magic bytes and sends them as attachments using Resend. It doesn't store files separately. Treat emailed files as untrusted and scan before opening. Type checks alone cannot prove a file safe.
- Run a real test from the preview and the final domain. Confirm receipt and reply-to, valid and invalid file handling, spam protection, email service failure, mobile and desktop behaviour.

## Before public launch
Confirm business details, professional registrations and wording with Nathan; review and complete the privacy information with retention, lawful basis, user rights, processor/transfer details as appropriate and any analytics/cookie requirements; verify secure inbox access and email handling; confirm service coverage and optional genuine project photographs/reviews. No analytics enabled by default. Do not publish until the review and testing are completed.

## Local tests
`npm test` (Node 22+; no dependencies). Tests mock external services and do not send real emails. Cloudflare deployment and live email tests remain necessary.
