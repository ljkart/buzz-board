# Buzz Board

Your X timeline as a magazine. Buzz Board reads the timeline you already follow, groups posts into stories, and
lays them out with headlines, summaries and sections, so you can catch up and stop instead of scrolling.

It runs on your own computer. There is no hosted service and no account with Buzz Board.

[![License: MIT](https://img.shields.io/badge/license-MIT-black.svg)](LICENSE)
![Node 24+](https://img.shields.io/badge/node-24%2B-black.svg)
![Runs locally](https://img.shields.io/badge/runs-locally-black.svg)

![The Buzz Board front page: a lead story, secondary stories and sections, with what is new marked](docs/screenshots/front-page-light.png)

<p align="center">
  <a href="#try-it-in-two-minutes">Try it</a> ·
  <a href="#getting-started">Connect your timeline</a> ·
  <a href="#before-you-use-it">Privacy and X's terms</a> ·
  <a href="#how-it-works">How it works</a>
</p>

## A look around

| Open a story | Dark, following your system |
| --- | --- |
| ![A story open in the reader, with its summary, why it matters and the source posts one tab away](docs/screenshots/story-light.png) | ![The front page in dark mode](docs/screenshots/front-page-dark.png) |

<p align="center">
  <img src="docs/screenshots/phone-front-page.png" width="300" alt="The front page on a phone" />
  &nbsp;&nbsp;
  <img src="docs/screenshots/phone-story.png" width="300" alt="A story open on a phone, in dark mode" />
</p>

The screenshots show the built-in demo edition, not a real timeline. Photo credits are in
[docs/CREDITS.md](docs/CREDITS.md).

## Try it in two minutes

You can look at Buzz Board before connecting anything. With [Node.js 24+](https://nodejs.org) installed:

```bash
git clone https://github.com/ljkart/buzz-board.git
cd buzz-board
npm install
npm run dev
```

Open http://localhost:5173. Without the local server running, the app shows a demo edition with sample stories.
When you want your own timeline, follow [Getting started](#getting-started).

## What it does

- **Stories, not posts.** Posts about the same thing become one story with a headline and summary. The source
  posts are one click away.
- **Read in place.** Linked articles and long threads open inside the story, formatted for reading.
- **Your own sections.** Describe sections in plain words, turn them on or off, reorder them, and mute subjects
  you never want to see. It can suggest sections from your own timeline.
- **Finite.** Every edition has an end. It marks what is new since your last visit and hides what you have read.
- **Time budget, saved stories, followed stories, quick read.** Small tools for getting through an edition.
- **Your choice of writer.** No model at all, a model on your own machine through Ollama, any model on
  OpenRouter with your own key, or Claude.

## Before you use it

**Buzz Board is not affiliated with X.** It reads your timeline by opening X in a Chrome profile on your
computer, signed in as you, the way you would in a browser. X's terms do not allow automated access, so using
this is at your own risk, and X can end the session or act against the account. The collector is deliberately
gentle: one pass an hour, no stealth tricks.

**Where your data goes**

- Posts, editions and settings stay on your computer, in `~/.buzz-board`.
- Your X password is never seen or stored by Buzz Board. You sign in yourself in a normal Chrome window. The
  Chrome profile in `~/.buzz-board/chrome-profile` holds that session, so treat the folder like a password.
- If you choose OpenRouter or Claude as the writer, the text of the posts in your timeline is sent to that
  provider to write the edition. With basic grouping or a local model, no post text is sent to any provider.
- Whichever writer you choose, the server fetches the articles your posts link to, and the app loads images
  and avatars from X and those sites, so those servers see requests from your computer.
- API keys are stored in `~/.buzz-board/settings.json`, readable only by your user.

## Requirements

- Node.js 24 or newer (the server runs TypeScript directly and uses the built-in SQLite)
- Google Chrome
- Optional: [Ollama](https://ollama.com) for a local model, or an OpenRouter or Anthropic key

## Getting started

```bash
npm install
```

Start the local server, which collects posts and writes editions:

```bash
npm run serve
```

In a second terminal, start the app:

```bash
npm run dev
```

Open the address it prints, press **Connect X account**, and sign in to X in the Chrome window that opens. The
window closes by itself and the first edition appears a minute or two later.

The account menu at the top right shows which X account is connected and whether it is signed in. **Sign out**
there ends the X session in Buzz Board's own Chrome profile; your everyday Chrome is not touched.

## Choosing who writes the stories

Open **Settings** from the account menu at the top right.

| Writer | Cost | Where post text goes | Notes |
| --- | --- | --- | --- |
| Basic grouping | Free | Nowhere | Groups posts by thread and link. Headlines are the first sentence of a post. |
| A model on this computer | Free | Nowhere | Needs Ollama and a capable model. Slow on laptops. |
| OpenRouter | Free to a few cents an edition | OpenRouter | Bring your own key. Free models are often rate limited. |
| Claude | Paid | Anthropic | Uses your key, or the sign-in from `ant auth login`. |

Settings shows an estimated price per edition for each model.

## Commands

| Command | What it does |
| --- | --- |
| `npm run serve` | Runs the local server: collects every hour and serves the app's data |
| `npm run dev` | Runs the app |
| `npm run login` | Opens the X sign-in window from the terminal |
| `npm run collect` | Collects once and writes an edition |
| `npm run publish-edition` | Writes a new edition from posts already collected |
| `npm run build` | Type-checks and builds the app |
| `npm run lint` | Lints the code |
| `npm test` | Runs the server tests |
| `npm run screenshots` | Retakes the README screenshots from the demo edition |

## Configuration

Environment variables, all optional:

| Variable | Default | Meaning |
| --- | --- | --- |
| `BUZZ_BOARD_HOME` | `~/.buzz-board` | Where data, settings and the Chrome profile live |
| `BUZZ_BOARD_PORT` | `8791` | Port of the local server |
| `BUZZ_BOARD_INTERVAL` | `60` | Minutes between editions (15 at the least) |
| `BUZZ_BOARD_CHROME` | found automatically | Path to Chrome, if it is not in a usual place |

## How it works

```
Chrome profile (your X session)
        │  collector reads the timeline data X sends its own web app
        ▼
   SQLite store ──► writer (basic, local model, OpenRouter or Claude)
        │                    groups posts into stories, sorts them into your sections
        ▼
   edition (JSON) ──► local API on 127.0.0.1 ──► the React app
```

- `server/` is the collector, the writers, the edition builder and the local API.
- `src/` is the app: React and TypeScript, built with Vite.
- The API listens on `127.0.0.1` only and refuses requests that do not come from this computer.

## Status

Early and personal. It works for its author's daily use on macOS. Windows and Linux are untested. X changes its
web app often, and the collector will break when it does.

The app is reachable only from the computer it runs on. The layout is built for phones too, but reading your own
edition on a phone is not supported yet.

## Contributing

Issues and pull requests are welcome. Run `npm run build`, `npm run lint` and `npm test` before sending a change.
`CLAUDE.md` holds the design principles the interface follows.
