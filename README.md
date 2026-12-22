<h1 align="center"><img src="ui/logo.svg" width="36" height="36" alt=""> JARVIS Web</h1>

<p align="center">A browser assistant for voice conversations, web research and everyday tasks.</p>

<p align="center">
  <strong><a href="https://jarvis-orbit.pages.dev/">Open JARVIS ↗</a></strong>
  &nbsp; · &nbsp; <a href="#quick-tour">Quick tour</a>
  &nbsp; · &nbsp; <a href="#run-locally">Run locally</a>
  &nbsp; · &nbsp; <a href="docs/hosting.md">Self-host</a>
</p>

[![JARVIS dashboard with the voice control, search, file creation, code and task shortcuts above the message box](docs/screenshots/dashboard.jpg)](https://jarvis-orbit.pages.dev/)

<p align="center">Choose <strong>Continue as guest</strong> to try it without an account or a download.<br>Guest activity clears when you leave or reload.</p>

## Quick tour

### Ask about your day

Type `My day` to see what’s left on your list. In this example, two tasks are done. Replying `Done 3` marks the star charts as printed.

![JARVIS answering My day with the two remaining tasks for a stargazing trip and a shortcut to complete the next one](docs/screenshots/my-day.jpg)

### Plan a trip and make the slides

| Track tasks | Create a presentation |
| :--- | :--- |
| [![My tasks with two of four preparations complete, plus a focus timer](docs/screenshots/tasks.jpg)](docs/screenshots/tasks.jpg) | [![Create file with PowerPoint selected and an outline for A guide to the night sky](docs/screenshots/presentation.jpg)](docs/screenshots/presentation.jpg) |
| Type `Add task Print star charts` or open **My tasks**. Tick off items as you go or start a focus timer. | Open **Create file**, choose **PowerPoint** and select **Use my text**. A blank line starts a new slide. |

The calculator, task list, timers and file tools work without API keys. You can also create Word documents and Excel spreadsheets from your own text.

### More to try

| Try this | What JARVIS does |
| --- | --- |
| `15% off £80`, then `Divide that by 4` | Carries £68 into the next calculation and returns £17. |
| `25 miles to km` | Converts the distance locally. |
| **Ctrl + K** | Opens quick actions to find a tool or a recent chat. |
| `Research light pollution` | Finds sources to explore. With AI connected, JARVIS can summarise the results. |
| `Quiz me on the solar system` | Starts a practice session when AI is available. |

## Connect AI and voice

Open **Settings → Voice & AI** to see which services the site offers. If you host your own copy, you can connect either provider independently.

- **Groq** handles chat, microphone transcription and AI drafts. Choose **Automatic**, **Quick**, **Careful** or **Study** under **Settings → Answer style**.
- **Fish Audio** reads replies aloud. Enter a 32-character voice ID you have permission to use, then turn on **Voice replies**.

<details>
<summary><strong>Privacy and provider usage</strong></summary>

Personal keys pass through the server you use. Only enter them on a server you trust. Providers may charge for usage.

Groq may receive recent messages, your display name, reference text and recorded audio. Fish Audio receives reply text for speech. Searches use Wikipedia and Bing News. AI research summaries send the topic and excerpts to Groq.

Signed-in preferences and saved chats stay in that browser. The hosted database stores account and session records, rate limits and shared usage counters.

</details>

## Run locally

Use [Node.js 24](https://nodejs.org/) with npm. The app has no third-party npm dependencies.

```sh
git clone https://github.com/6yrvs/jarvis-web-open.git
cd jarvis-web-open
npm run dev
```

Open [localhost:4173](http://localhost:4173) and choose **Continue as guest**. The preview runs on your computer and keeps test accounts in memory. Press **Ctrl + C** to stop it.

## Host a copy

Follow the [Cloudflare Pages setup guide](docs/hosting.md) to deploy the site, enable accounts and set limits for shared AI and voice.

## Development

Run `npm test` to build and test the app with simulated provider responses. Before proposing a fix, include a regression test and remove private details from examples, screenshots and logs.

- [Interface and local tools](ui/) · [Server and provider integrations](worker/)
- [Build script](scripts/embed.mjs) · [Tests](test/) · [Test runs](https://github.com/6yrvs/jarvis-web-open/actions/workflows/test.yml)

## Licence

Copyright © 2026 6yrvs and JARVIS Web contributors.

JARVIS Web uses the [GNU Affero General Public License, version 3 only](LICENSE), without warranty. If you modify it and let people use your version over a network, offer them the complete corresponding source at no charge. Keep the [source link](docs/hosting.md#source-link) current.

[DM Mono](ui/type/dm-mono-OFL.txt) and [Manrope](ui/type/manrope-OFL.txt) retain their SIL Open Font License notices. Third-party accounts, model weights, voices and provider usage are separate from this distribution.
