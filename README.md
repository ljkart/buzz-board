# Buzz Board

**Stop chasing your feeds. Read them like a magazine.**

You follow good things in too many places: X, Reddit, YouTube, Hacker News, the news. Keeping up means opening
each one and scrolling until you lose an hour.

Buzz Board brings them to one page and edits them for you. A built-in AI writer groups everything about the same
thing into one story, gives it a headline and a summary, and sorts it into the sections you asked for. You scan
the front page, read what matters, and you are done.

It runs on your own computer. No hosted service, no account, your own choice of AI.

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

**A desk.** One subject followed across Reddit, X, YouTube, Hacker News and news sites. The bars under each
story show how widely it is being discussed.

![The AI desk: a lead story and two secondaries, each marked with how widely it is discussed, and the desk switcher under the masthead](docs/screenshots/desk-light.png)

<p align="center">
  <img src="docs/screenshots/phone-front-page.png" width="260" alt="The front page on a phone" />
  &nbsp;&nbsp;
  <img src="docs/screenshots/phone-story.png" width="260" alt="A story open on a phone, in dark mode" />
  &nbsp;&nbsp;
  <img src="docs/screenshots/phone-desk.png" width="260" alt="The AI desk on a phone" />
</p>

The screenshots show the built-in demo edition and demo desk, not a real timeline. Photo credits are in
[docs/CREDITS.md](docs/CREDITS.md).

## Try it in two minutes

You can look at Buzz Board before connecting anything. With [Node.js 24+](https://nodejs.org) installed:

```bash
git clone https://github.com/ljkart/buzz-board.git
cd buzz-board
npm install
npm run dev
```

Open http://localhost:5173. Without the local server running, the app shows a demo edition with sample stories
and one demo desk, AI, beside it.
When you want your own timeline, follow [Getting started](#getting-started).

## What you get

- **A front page, not a feed.** One lead story, clear secondaries and compact briefs, so the whole edition can
  be scanned at a glance.
- **Stories, not posts.** Twenty posts about the same event become one story with a headline and a summary. The
  original posts sit one click underneath.
- **Desks for the subjects you care about.** Name a subject, such as AI, films or Formula 1, and its desk gathers
  what is new each day from Reddit, X, YouTube, Hacker News and news sites, capped at the number of stories you
  set. See [Desks](#desks).
- **Your X timeline, edited.** The accounts you already follow, turned into an edition every hour.
- **Written the way you want.** Describe your sections in plain words, reorder them, and mute subjects you never
  want to see. It can suggest sections from your own reading.
- **Read in place.** Linked articles and long threads open inside the story, set for reading.
- **Explain simply.** One click on an open story gives a plain version: what happened, the terms a newcomer
  would not know, and why people care. Written when you ask, by the model you chose.
- **An edition that ends.** It marks what is new since your last visit, hides what you have read, and has a
  visible last page.
- **Tools for a busy day.** A time budget (2 minutes, 5 minutes, or all of it), quick read, saved stories, and
  followed stories that tell you when there is an update.
- **Laptop and phone layouts, light and dark.** The phone layout is its own composition, not a shrunken desktop.

### Your computer, your AI

- **Runs locally.** Posts, editions and settings stay in a folder on your machine.
- **Pick the writer.** No AI at all (free, simple grouping), a model on your own computer through Ollama, any
  model on OpenRouter with your own key, or Claude. See [Choosing who writes the stories](#choosing-who-writes-the-stories).
- **A backup writer.** With OpenRouter, a second model writes the edition when the first is busy or fails.
- **You see the cost.** Settings shows an estimated price per edition for every model.

## Before you use it

**Buzz Board is not affiliated with X.** It reads your timeline by opening X in a Chrome profile on your
computer, signed in as you, the way you would in a browser. X's terms do not allow automated access, so using
this is at your own risk, and X can end the session or act against the account. The collector is deliberately
gentle: one pass an hour, no stealth tricks. The same applies to Reddit if you sign in to it for a desk: Reddit
is read as you, in an ordinary Chrome, at a person's pace.

**Where your data goes**

- Posts, editions and settings stay on your computer, in `~/.buzz-board`.
- Your X password is never seen or stored by Buzz Board. You sign in yourself in a normal Chrome window. The
  Chrome profile in `~/.buzz-board/chrome-profile` holds that session, so treat the folder like a password.
- If you choose OpenRouter or Claude as the writer, the text of the posts in your timeline is sent to that
  provider to write the edition. With basic grouping or a local model, no post text is sent to any provider.
- Whichever writer you choose, the server fetches the articles your posts link to, and the app loads images
  and avatars from X and those sites, so those servers see requests from your computer.
- API keys are stored in `~/.buzz-board/settings.json`, readable only by your user.
- Desks search other platforms for the phrases you give them, so those platforms and search services see the
  phrases. Keys for those sources are kept in `~/.config/last30days/.env`, the file the last30days skill reads;
  Buzz Board writes only the names it knows into that file.
- Anything running on your computer under your user can reach the local server, and, while a desk reads Reddit,
  the Chrome it uses. Buzz Board is meant for a computer only you use.

## Requirements

- Node.js 24 or newer (the server runs TypeScript directly and uses the built-in SQLite)
- Google Chrome
- Optional: [Ollama](https://ollama.com) for a local model, or an OpenRouter or Anthropic key
- For desks only: Python 3 as `python3`, and the last30days skill for Claude Code in
  `~/.claude/skills/last30days` (or set `BUZZ_BOARD_LAST30DAYS` to its folder). YouTube also needs `yt-dlp`.
  Without these the timeline edition works as usual and desks stay empty.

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

By default the **For you** tab is read. Settings → Sources → X timeline → Manage switches to **Following**.

### As a desktop app

One command instead of two terminals:

```bash
npm run desktop
```

It builds the app and opens it in its own window, with the local server running inside it. Closing the window
keeps Buzz Board in the menu bar, so editions keep being made; **Quit** there ends it. The menu bar icon can
also open it at login, and a notification says when a new edition is ready.

Stop `npm run serve` before you open it, since both use the same port and the same data.

To install it on a Mac like any other app:

```bash
npm run desktop:install
```

That writes `release/Buzz Board-<version>-arm64.dmg` (or `-x64` on an Intel Mac). Open it and drag Buzz Board
to Applications. The installer is not signed with an Apple Developer ID, so it opens without warnings on the
Mac that built it, but macOS will block it on another Mac. Run the command again after changing the code,
and replace the copy in Applications.

## Desks

A desk is a daily edition about one subject, made from sources beyond your timeline.

1. Open **Settings → Desks**, say what you want to follow, and press **Draft my desk**. The chosen model drafts
   a name, search phrases and sections, which you can edit before adding it. Up to eight desks.
2. For each desk choose how many stories a day it shows (5 to 20) and the hour it should be ready by.
   **Rename**, **Search now** and **Remove** are beside it.
3. Desks appear next to **My timeline** at the top of the page.

Each day's edition shows only what the desk has not shown before. Further stories of the day are listed by
headline, and yesterday's edition goes unless you saved stories from it.

**Sources.** Settings → Sources lists every source with the account it reads as, whether it is connected, and
when it was last read. **Manage** on a row lets you check it now, switch account, enter a key, or turn it off.

| Source | What connecting takes |
| --- | --- |
| Reddit | Sign in once in a Chrome window Buzz Board opens. A Reddit app ID and secret also work. |
| X search | Your X sign-in from a browser on this computer, or an xAI key. |
| YouTube | `yt-dlp` installed. No account. |
| Hacker News, Polymarket | Nothing. |
| News sites | An Exa or Brave search key. |
| Bluesky | Your handle and an app password. |
| TikTok, Instagram | A ScrapeCreators key (paid after a free allowance). |

On a Mac, Reddit is read in a Chrome window that minimises itself as soon as it starts. On other systems that
window is visible while a desk is being made.

## Choosing who writes the stories

Open **Settings** from the account menu at the top right.

| Writer | Cost | Where post text goes | Notes |
| --- | --- | --- | --- |
| Basic grouping | Free | Nowhere | Groups posts by thread and link. Headlines are the first sentence of a post. |
| A model on this computer | Free | Nowhere | Needs Ollama and a capable model. Slow on laptops. |
| OpenRouter | Free to a few cents an edition | OpenRouter | Bring your own key. Free models are often rate limited. |
| Claude | Paid | Anthropic | Uses your key, or the sign-in from `ant auth login`. |

Settings shows an estimated price per edition for each model.

With OpenRouter you can also pick a backup model. It is asked only when the first model fails or is rate
limited, which free models often are. A free first model with a cheap paid backup costs nothing on most days.

## Commands

| Command | What it does |
| --- | --- |
| `npm run serve` | Runs the local server: collects every hour and serves the app's data |
| `npm run dev` | Runs the app |
| `npm run desktop` | Builds the app and opens it as a desktop app, with the server inside |
| `npm run desktop:install` | Builds a Mac installer (`.dmg`) into `release/` |
| `npm run login` | Opens the X sign-in window from the terminal |
| `npm run collect` | Collects once and writes an edition |
| `npm run publish-edition` | Writes the whole day's edition again from posts already collected |
| `npm run desk -- <id>` | Makes one desk's edition now; without an id, lists the desks |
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
| `BUZZ_BOARD_STATIC` | not set | Folder of built pages for the server to hand out; the desktop app sets it |
| `BUZZ_BOARD_INTERVAL` | `60` | Minutes between editions (15 at the least) |
| `BUZZ_BOARD_CHROME` | found automatically | Path to Chrome, if it is not in a usual place |
| `BUZZ_BOARD_LAST30DAYS` | `~/.claude/skills/last30days` | Folder of the last30days skill that desks search with |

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

Desks take a second route into the same writer: the last30days skill searches each source for the desk's
phrases, and Reddit is read directly in the signed-in Chrome profile.

- `server/` is the collector, the desk research, the writers, the edition builder and the local API.
- `src/` is the app: React and TypeScript, built with Vite.
- The API listens on `127.0.0.1` only and refuses requests that do not come from this computer.

## Status

Early and personal. It works for its author's daily use on macOS. Windows and Linux are untested. X changes its
web app often, and the collector will break when it does. Desks are newer than the timeline edition and depend
on a separate skill and on each platform staying reachable, so expect rough edges there.

The app is reachable only from the computer it runs on. The layout is built for phones too, but reading your own
edition on a phone is not supported yet.

## Contributing

Issues and pull requests are welcome. Run `npm run build`, `npm run lint` and `npm test` before sending a change.
`CLAUDE.md` holds the design principles the interface follows.
