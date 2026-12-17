# Clinical-Nursing-
Clinical Nursing Student Evaluation System

## Deploying the AI grading function

The GitHub Pages site is static and cannot run Netlify Functions. The repository already configures Netlify to publish the project root and deploy functions from `netlify/functions` in `netlify.toml`; deploy this repository to a Netlify site as well as GitHub Pages.

1. Create or connect a Netlify site to this repository and deploy the branch containing `netlify.toml`. No build command is needed.
2. In the Netlify site's environment variables, set `ANTHROPIC_API_KEY`. Also set `FB_PROJECT_ID`, `FB_CLIENT_EMAIL`, and `FB_PRIVATE_KEY` so `ai-grade` can check the authenticated user's instructor document in Firestore. These values must come from the Firebase project/service account; keep the private key in Netlify and do not commit it. `AI_MODEL` and `FB_API_KEY` are optional.
3. Copy the actual Netlify site's HTTPS URL (for example, `https://<site-name>.netlify.app`) into `ADMIN_API` near the top of `index.html`, then deploy the updated frontend to GitHub Pages. Do not use a guessed hostname. `ADMIN_API` is shared by the admin and AI grading functions.
4. Verify `https://<site-name>.netlify.app/.netlify/functions/ai-grade` responds with `405` to a GET request (the function is deployed; it accepts POST and OPTIONS), not `404`. Then try AI grading from the GitHub Pages site.

The frontend cannot discover the Netlify site's hostname automatically. Without `ADMIN_API`, GitHub Pages now reports that the URL needs configuration rather than sending function requests to the GitHub Pages origin. No remote Netlify or GitHub Pages deployment is performed by repository changes alone.

## Firestore rules

`firestore.rules` is present, but this repository has no `firebase.json` configuring it for Firebase CLI deployment. These rules are not deployed by the Netlify setup above; manage/deploy them separately through the Firebase project.
