# Instructions for AI assistants working on kurtis-lam

Do these in every change, without being asked:

1. Compare your result with the files you were given and work out what actually changed.
2. Keep changes consistent across nav links, footer links, section numbering, filter counts (like `#count-all`), and the `Ctrl+K` command palette index (`IDX`) in `public/index.html` whenever you add, move, or remove a section or project.
3. Clean up dead HTML, CSS, or JavaScript references when removing a section or feature so nothing throws runtime errors.
4. Keep `public/assets/me/` tracked in git (do not re-add it to `.gitignore`) and do not break the rewrite/ignore rules in `firebase.json` — GitHub Actions deploys `public/` directly to Firebase Hosting on every push to `main`.
5. Never change `projectId` or deployment settings in `.github/workflows/firebase-hosting-merge.yml` or commit anything from `credentials/`.
6. Include every modified file in the files you return and in the git commands.
7. After making changes, commit each logical change separately with a clear commit message, then push to `main` (which triggers Firebase Hosting deployment).
