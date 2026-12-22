# JARVIS Web

**[Open JARVIS ↗](https://jarvis-orbit.pages.dev/)**

Choose **Continue as guest** to try JARVIS in your browser without an account or a download. If you already have an account, choose **Sign in**.

A personal assistant you can run in your browser and host on your own Cloudflare Pages project. Start in guest mode with a calculator, tasks, focus timers and Office file creation. Add AI chat and voice when you want them.

[Run locally](#run-locally) · [Connect AI and voice](#connect-ai-and-voice) · [Host a copy](#host-a-copy) · [Licence](#licence)

## Run locally

Use [Node.js 24](https://nodejs.org/) with npm. There are no third-party npm packages to install.

```sh
git clone https://github.com/6yrvs/jarvis-web-open.git
cd jarvis-web-open
npm run dev
```

Open [localhost:4173](http://localhost:4173) and choose **Continue as guest**. Press Ctrl+C in your terminal to stop the server. You can also download the repository as a ZIP, extract it, and run `npm run dev` in the extracted folder.

Try these without any provider keys.

| Type or click | What happens |
| --- | --- |
| `15% off £80` then `Divide that by 4` | The calculator returns £68 and then £17. |
| `Add task Revise cash flow` then `My day` | Your new task appears in the daily overview. |
| `25 miles to km` | JARVIS converts the distance locally. |
| **Ctrl+K** | Find a tool or jump to a recent conversation. |
| **Create file → Use my text** | Make a Word document, PowerPoint presentation or Excel workbook locally. |

The development server listens on the loopback interface and uses an in-memory database. Test accounts disappear when the process stops. Guest data clears when you exit or reload. Use a fresh browser profile for local tests. To test owner sign-in, set the `TEST_OWNER_PASSWORD` environment variable before starting the server. Use a unique test password of at least 14 characters.

## Connect AI and voice

Open **Settings → Voice & AI** on a deployment you trust. Groq handles chat, AI file drafts and microphone transcription. Fish Audio provides spoken replies. Use a voice you have permission to use and enter its 32-character model ID. Each service is optional and may charge for usage.

- Select **Automatic**, **Quick**, **Careful** or **Study** in Settings.
- Try `Quiz me on compound interest` or `Double-check that`.
- Use `Research battery recycling` to request a linked summary. Check the sources before relying on it.
- After an answer, try `Turn that into a PowerPoint` and review the brief before creating the file.

### Where your data goes

Personal provider keys pass through the server you use. Only enter them on a server you trust. Chat requests may include recent messages, your chosen display name and any reference text you attach. Voice input sends audio to Groq. Enabling spoken responses sends reply text to Fish Audio. Searches use Wikipedia and Bing News. AI research summaries send the topic and excerpts to Groq.

Signed-in profile data such as preferences and saved chats stays in that browser. The hosted database stores account and session records, rate limits and shared usage counters. A different deployment starts with its own database and configuration. Never commit private credentials, databases or account exports.

## Host a copy

Run `npm test` to build the app and run the automated tests. They use local fixtures and simulated provider responses. Run `npm run build` to generate just the deployment files. The build replaces the generated `public/` directory.

1. Create a new Cloudflare Pages project. For a Git-based build, use Node.js 24, build command `npm run build`, and output directory `public`. For [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/), upload only the contents of `public/`, including `_worker.js` and `_routes.json`.
2. Start with guest access. For member registration, create a new [D1 database binding](https://developers.cloudflare.com/pages/functions/bindings/#d1-databases) named `JARVIS_ACCOUNTS`. The Worker creates its tables on first use.
3. Set any optional values below in your own project. Keep secrets server-side and separate preview from production. Redeploy after changes.
4. Try guest access, a local calculation and your chosen sign-in options. Check your provider limits before enabling shared services.

| Setting | Purpose |
| --- | --- |
| `JARVIS_PASSWORD` | Optional owner sign-in secret of 14–256 characters. Use a unique, random password. |
| `JARVIS_PUBLIC_ORIGIN` | Required for shared services. Use the exact HTTPS origin, such as `https://assistant.example`, with no path or trailing slash. |
| `JARVIS_GROQ_KEY` | Optional server secret for shared chat and dictation. |
| `JARVIS_FISH_KEY` and `JARVIS_VOICE_ID` | Optional shared speech secret and matching voice ID. |
| `JARVIS_CHAT_LIMIT`, `JARVIS_MIC_LIMIT`, `JARVIS_SPEECH_LIMIT` | Daily site limits in AI units, microphone requests and speech bytes. Defaults are 120, 60 and 12,000. Set a limit to 0 to disable that service. |
| `JARVIS_SOURCE_URL` | Public HTTPS build variable linking to the source for your running version. It appears on the welcome screen and in Settings. |

**Shared keys can incur charges from visitors.** Shared access requires D1, an exact origin match and your own provider credentials. The included test workflow has read-only repository permissions and no deployment step.

## Development

- `ui/` contains the browser interface, local tools and Office file generation.
- `worker/` contains request handling, provider integrations, sessions and usage controls.
- `scripts/embed.mjs` prepares the static files and Worker for Pages.
- `test/` contains the local preview and Node.js tests.

Run `npm test` before proposing changes. Include a small regression test for a bug fix. Remove private details from example prompts, screenshots and logs.

## Licence

Copyright © 2026 6yrvs and JARVIS Web contributors.

JARVIS Web is free software under the [GNU Affero General Public License, version 3 only](LICENSE), without warranty. If you modify it and allow people to interact with your version over a network, offer them the complete corresponding source at no charge. Set `JARVIS_SOURCE_URL` at build time to the publicly accessible source for your version, including the build and installation scripts. Keep that offer current.

The bundled [DM Mono](ui/type/dm-mono-OFL.txt) and [Manrope](ui/type/manrope-OFL.txt) fonts retain their respective SIL Open Font License notices. Third-party accounts, model weights, voices and provider usage are separate from this distribution.
