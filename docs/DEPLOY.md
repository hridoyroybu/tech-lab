# Deploy the frontend for free (GitHub Pages)

The online version is the **browser-only** part of the lab: the pages marked "simulated", plus login. Everything that needs the backend stays on your laptop with Docker.

Address: `https://<your-github-user>.github.io/tech-lab/`
Workflow: [`.github/workflows/deploy-pages.yml`](../.github/workflows/deploy-pages.yml). It runs on every push to `main` that touches `frontend/`, and has a "Run workflow" button. It runs the frontend tests first and publishes only if they pass.

Tests: the frontend tests are in [`frontend-tests.yml`](../.github/workflows/frontend-tests.yml): unit tests with a build, browser tests, and browser tests of the online version. [`ci.yml`](../.github/workflows/ci.yml) runs them on pull requests into `develop` or `main` that change `frontend/`, and after a merge into `develop`. The deploy runs the same file on `main`. The backend services have [`backend-tests.yml`](../.github/workflows/backend-tests.yml), which is skipped until you switch it on: see [TESTING.md](TESTING.md#github).

## From change to live site

1. **Feature branch → `develop`:** open a pull request. CI tests it. Merging publishes nothing.
2. **Try `develop` on your laptop:** normal mode, and online mode (see below).
3. **`develop` → `main`:** open a pull request. CI tests it again. Merging starts the deploy, which publishes the site only if the tests pass. If one fails, the current site stays online.

## The one switch

`hasBackend` in `frontend/src/environments/environment*.ts` decides how the app runs. If the line is missing, it counts as `true`.

| `hasBackend` | Where | What you get |
|---|---|---|
| `true` | Your laptop (`npm start`, Docker) | Every lab. The Real/Simulated toggle works. Login goes through the backend. |
| `false` | GitHub Pages | Only simulated labs, in the sidebar, the home page and search. The toggle is locked. Real labs open a "needs the backend" page. Login talks to Cognito directly. |

Only `frontend/src/core/config/app-mode.ts` reads the setting; everything else asks that file.

The online build uses its own config file, `environment.pages.ts` (git-ignored). `frontend/scripts/write-pages-env.mjs` writes it with `hasBackend: false`, and `ng build --configuration pages` uses it. Your own `environment.ts` and `environment.prod.ts` are never touched.

To try the online mode on your laptop:

```powershell
cd frontend; node scripts/write-pages-env.mjs; npx ng serve --configuration pages --port 4301
```

Login there needs real values; without them the file keeps the placeholders. Browsing the labs works anyway.

A page counts as simulated when `simulated: true` is set in `frontend/src/shared/data/features.data.ts`. That file is the only list; the sidebar reads it too.

## One-time setup

### 1. GitHub
1. Go to Settings → Pages → Build and deployment → Source, and choose **GitHub Actions**.
2. Go to Settings → Secrets and variables → Actions → **Variables**, and add these. They are public values that end up in the browser:
   - `COGNITO_REGION`, `COGNITO_USER_POOL_ID`, `COGNITO_AUTH_DOMAIN`
   - `COGNITO_CLIENT_ID`: the **new** client from step 2, not your local one
   - Optional, only for push messages: `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_STORAGE_BUCKET`, `FIREBASE_MESSAGING_SENDER_ID`, `FIREBASE_APP_ID`, `FIREBASE_MEASUREMENT_ID`, and `VAPID_KEY` (the Firebase web push key)
3. On a free GitHub account, Pages only works for **public** repositories. Your real config files stay out of git (they are git-ignored), so making the repo public does not expose them. A public repo also shows its whole git history, so check that for secrets first.

Add the Variables **before** merging to `main`. Without the four `COGNITO_…` ones the deploy stops with an error, so a site with a broken login is never published. The Firebase ones never stop a deploy: until they are set, push messages are simply off. To turn them on later, add the Variables and press **Run workflow** on the deploy.

The workflow sets the login return address itself: `https://<user>.github.io/<repo>/callback`.

### 2. AWS Cognito: a client without a secret
Your local login sends the code to the backend, which adds the client secret. Online there is no backend, so the browser talks to Cognito directly. It uses PKCE, which is safe without a secret.

1. Cognito → your user pool → App clients → **Create app client**, of type "Single-page application (SPA)". That type has no client secret.
2. OAuth: **Authorization code grant**, with scopes `openid` and `email`, plus the identity providers you use (Google, etc.).
3. Allowed callback URLs: `https://<user>.github.io/tech-lab/callback`, and `http://localhost:4200/callback` to try online mode on your laptop.
4. Allowed sign-out URLs: `https://<user>.github.io/tech-lab` and `http://localhost:4200` (no trailing slash).
5. Put this client's id in the `COGNITO_CLIENT_ID` variable. Your local client stays as it is.
6. Decide on self sign-up (user pool → Sign-up). When it is on, anyone on the internet can create an account.

### 3. Firebase (only if you want push messages online)
The Firebase web config is public by design. Limit where its API key works: Google Cloud console → APIs & Services → Credentials → the browser key → Application restrictions → **Websites**, and add `http://localhost:4200/*` and `https://<user>.github.io/*`.

Firebase's "Authorized domains" list is not needed: it is for Firebase's own login, and this app logs in with Cognito.

## Check after the first deploy
- The Actions run is green, and the address loads.
- Refreshing a deep link (for example `/tech-lab/hashing`) works.
- Login goes to Cognito and comes back with your name. The JWT Inspector shows your token.
- The sidebar toggle is locked, and only simulated labs are listed.
- Opening `/tech-lab/dataflow-hub` shows "This lab needs the backend".

## Turn it off
Settings → Pages → open the menu (⋯) next to the site address → **Unpublish site**. The repository and its settings stay as they are.

The next successful deploy puts the site back online. To keep it off, also disable the workflow: Actions → "Deploy frontend to GitHub Pages" → ⋯ → **Disable workflow**.
