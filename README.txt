PERSOXALT — GitHub Pages frontend package

CONTENTS
- index.html: actual PERSOXALT application interface, placed at repository root so GitHub Pages can serve it instead of the README.
- CNAME: custom domain for this Pages site.
- PERSOXALT_APP_BACKUP.html: backup copy of the same app.

INSTALL
1. Extract this ZIP.
2. In GitHub repository PHENIX-11/persoxalt, upload index.html and CNAME to the repository ROOT (not inside public/).
3. When GitHub asks, replace/overwrite the existing files if prompted.
4. Commit the changes to the main branch.
5. Keep Settings > Pages set to Deploy from a branch, branch main, folder /(root).

IMPORTANT LIMITATION
This package fixes the GitHub Pages entry point and publishes the PERSOXALT frontend. The app currently uses browser localStorage/IndexedDB for its data. This package does NOT activate cross-device cloud sync, server-side password authentication, or Google Drive integration. Those require a separately deployed and fully integrated backend; GitHub Pages cannot run server.js.
