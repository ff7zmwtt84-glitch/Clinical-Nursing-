# Clinical Study

Clinical Nursing Student Evaluation System

## GitHub Pages

The site is served directly from the `main` branch root through GitHub Pages. The frontend is static and needs no Netlify deployment. Repository rename changes the project-page URL to `https://ff7zmwtt84-glitch.github.io/Clinical-Study/`; relative assets and the service worker work from that project path.

## Firebase Functions

The AI grading and admin endpoints run in Firebase Functions in `us-central1`. `firebase.json` connects the function source and the existing `firestore.rules` to Firebase CLI deployment. Functions use Firebase Admin SDK credentials supplied by the runtime and verify Firebase ID tokens; the AI endpoint also requires the instructor's `users/{uid}` document.

The Firebase project must have billing enabled for Cloud Functions. From an authenticated Firebase CLI session, set the Anthropic key as a secret and deploy:

```sh
firebase functions:secrets:set ANTHROPIC_API_KEY --project clinical-nursing
firebase deploy --only functions,firestore:rules --project clinical-nursing
```

`AI_MODEL` is optional and defaults to `claude-sonnet-5-5`. Never commit API keys, service-account keys, or local `.env` files.

GitHub Pages and Firebase Functions deploy separately. The repository changes configure the site and functions, but do not deploy either service or set secrets. After the Firebase functions deploy, verify a GET to `https://us-central1-clinical-nursing.cloudfunctions.net/aiGrade` returns `405`, then test grading from the GitHub Pages site.
