# PERSOXALT Cloud backend foundation (NOT production-ready)

This package preserves the original PERSOXALT HTML as `original-persoxalt.html` and includes a backend foundation for a single-password portal with owner-authorized Google Drive access.

## Important status
This is **not yet the finished integrated website**. The original 7.8 MB app still uses browser-side IndexedDB/localStorage. The backend API is a foundation; the original app UI has not yet been rewired to these endpoints. Do not deploy this as a public vault until integration, testing, persistent encrypted token storage, CSRF protection, session-store configuration, and hosting hardening are complete.

## Intended flow
- Owner connects Google Drive once using the server-side OAuth web flow.
- Owner sets one PERSOXALT password (only its bcrypt hash is stored).
- Devices log in to PERSOXALT using that password; they do not need to sign into Gmail.
- Files are stored in the owner's Google Drive workspace folder.

## Hosting requirements
A Node.js host that supports persistent private storage (or a managed secret store + persistent encrypted token store), HTTPS, environment variables, and a stable public URL. Basic static-only hosting such as plain GitHub Pages cannot run this backend.

## Google OAuth configuration
Use the existing OAuth client of type Web application. Add the exact origin of the deployed site to Authorized JavaScript origins only if the browser app uses it. Add this exact callback under Authorized redirect URIs:
`https://persoxalt.phenix-groups-of-companies.com/owner/google/callback`

The OAuth client secret belongs only in the hosting provider's secret environment variables. Never put it in HTML, JavaScript, GitHub, or send it in chat. Request only `https://www.googleapis.com/auth/drive.file`.

## Before deployment
1. Choose a Node.js hosting provider.
2. Set environment variables using the host's private settings.
3. Generate `PERSOXALT_PASSWORD_HASH` locally with bcrypt; never put the plaintext password in source code.
4. Configure Google OAuth redirect URI exactly as above.
5. Finish integrating `original-persoxalt.html` with `/api/login`, `/api/files`, upload, download and logout endpoints.
6. Add CSRF protections, persistent server-side sessions, file-size limits, audit/logging, backup/restore strategy, and verify access controls.
7. Only then point the IONOS subdomain to the Node host.

## API routes included
- `POST /api/login`
- `POST /api/logout`
- `GET /api/status`
- `GET /api/files`
- `POST /api/files` (multipart `file`, 100 MB limit)
- `GET /api/files/:id/download`
- `DELETE /api/files/:id`
- `GET /owner/google/connect`
- `GET /owner/google/callback`

This foundation intentionally does not embed credentials.
