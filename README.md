# Buzz Board

Your X timeline as a magazine. Buzz Board reads the timeline you already follow, groups posts into stories, and
lays them out with headlines, summaries and sections, so you can catch up and stop instead of scrolling.

It runs on your own computer. There is no hosted service and no account with Buzz Board.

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
  provider to write the edition. With basic grouping or a local model, nothing leaves your computer.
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

Without the server running, the app shows a demo edition made of invented stories.

## Choosing who writes the stories

Open **Settings** (the gear icon).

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

## Configuration

Environment variables, all optional:

| Variable | Default | Meaning |
| --- | --- | --- |
| `BUZZ_BOARD_HOME` | `~/.buzz-board` | Where data, settings and the Chrome profile live |
| `BUZZ_BOARD_PORT` | `8791` | Port of the local server |
| `BUZZ_BOARD_INTERVAL` | `60` | Minutes between editions |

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

## Contributing

Issues and pull requests are welcome. Run `npm run build` and `npm run lint` before sending a change.
`CLAUDE.md` holds the design principles the interface follows.
