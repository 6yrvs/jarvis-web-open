# Host JARVIS on Cloudflare Pages

[Back to JARVIS Web](../README.md) · [Try the hosted app](https://jarvis-orbit.pages.dev/)

You can start with guest access alone. Add accounts, shared chat or speech when you need them. Each deployment has its own configuration and database.

## 1. Test your copy

Use Node.js 24 with npm. Run these commands from the repository root.

```sh
npm test
npm run dev
```

Visit [localhost:4173](http://localhost:4173) in a fresh browser profile. Select **Continue as guest** and try `15% off £80`. You should see £68. The development server listens on the loopback interface and uses an in-memory database. Stopping the process clears test accounts.

To test owner sign-in locally, set `TEST_OWNER_PASSWORD` before starting the server. Use a unique test password of at least 14 characters. Keep production credentials out of local tests.

## 2. Deploy the site

Choose one publishing method.

| Method | Configuration |
| --- | --- |
| Git integration | Connect your repository to a new Pages project. Use Node.js 24, build command `npm run build` and output directory `public`. |
| [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) | Run `npm run build`. Upload the contents of `public/` with `_worker.js` and `_routes.json` at the root. |

Each build replaces the generated `public/` directory. Make changes in the source files. The included GitHub workflow runs tests with read-only repository access and has no deployment step.

### Source link

Set the public build variable `JARVIS_SOURCE_URL` to an HTTPS URL for the complete source of the version you are running, including build and installation scripts. Use a public link without credentials, a query string or a fragment. The link appears on the welcome screen and in Settings. Update it when you change where your code lives.

## 3. Enable accounts and shared services

For member registration or shared services, create a new [D1 database binding](https://developers.cloudflare.com/pages/functions/bindings/#d1-databases) named `JARVIS_ACCOUNTS`. The Worker creates the tables on first use.

Configure these optional runtime values in your Pages project. Store the owner password and provider keys as secrets. Keep preview and production credentials separate. Never commit credentials, databases or account exports.

| Setting | Purpose |
| --- | --- |
| `JARVIS_PASSWORD` | Owner sign-in. Use a unique, random password of 14–256 characters. |
| `JARVIS_PUBLIC_ORIGIN` | Exact HTTPS origin for shared services, such as `https://assistant.example`. Omit paths and trailing slashes. |
| `JARVIS_GROQ_KEY` | Server secret for shared chat and dictation. |
| `JARVIS_FISH_KEY` and `JARVIS_VOICE_ID` | Server secret and a 32-character voice model ID for shared speech. |

**Shared access can incur charges from visitors.** It requires D1, an exact origin match and your own provider credentials. Check your provider limits and set daily caps before enabling it.

| Daily site limit | Default | Unit |
| --- | ---: | --- |
| `JARVIS_CHAT_LIMIT` | 120 | AI units |
| `JARVIS_MIC_LIMIT` | 60 | Microphone requests |
| `JARVIS_SPEECH_LIMIT` | 12,000 | Speech bytes |

Set a limit to `0` to disable that shared service. Redeploy after changing settings or bindings.

## 4. Check the deployment

- Open the site in a fresh browser session and try the guest calculation again.
- Open **Source code · AGPLv3** and confirm the link points to your copy.
- Test each sign-in option you enabled. For shared services, check **Settings → Voice & AI** on the production domain.
- Review the [licence](../LICENSE) before distributing a modified copy.
