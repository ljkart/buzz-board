# Buzz Board

Your X timeline as a daily magazine: posts grouped into stories with headlines, summaries and sections.

Stack: Vite, React, TypeScript. `npm run dev` to run, `npm run build` to build.

## Design Context

### Users
- First user is the owner: a daily X reader who loses time to scrolling and wants to stay up to date without the feed.
- Later: anyone who wants their X timeline as something readable.
- They open it whenever they want the latest news and updates, not only once a day. Most often in the morning on a laptop and on a phone on the go.
- Job to be done: "Show me what happened in my timeline, grouped into stories with clear headlines and categories, so I can scan it all quickly, read what matters, and stop."

### Brand Personality
- Three words: editorial, brisk, confident.
- Voice: a sharp magazine editor. Clear headlines, no hype, no filler.
- Emotional goals: in control, informed, finished. Reading should feel like picking up a well-made magazine, never like being pulled down a feed.

### Aesthetic Direction
- Modern magazine: bold headlines, strong art direction, real typographic hierarchy, images used with intent.
- Dense front page: many headlines visible at once so the whole edition can be scanned. Density comes from a disciplined column grid and tight type, not from clutter.
- References (for feel, not to copy): Monocle, weekend newspaper supplements, printed magazine contents pages.
- Anti-references:
  - Cluttered news sites: no banners, pop-ups, widget sidebars or "trending now" tickers.
  - SaaS dashboards: no rounded cards with drop shadows, metric tiles or sidebar navigation.
- Theme: light by default (daytime reading on laptop and phone), with a dark variant that follows the system setting.
- Platforms: responsive web. Laptop and phone are both first-class; the phone layout is re-composed, not a shrunken desktop.

### Design Principles
1. **Stories, not posts.** The unit on screen is a headline with a summary. Source posts sit underneath, one step away.
2. **Dense but ordered.** Fit a lot on the front page, and make the hierarchy obvious at a glance: one lead, clear secondaries, compact briefs.
3. **Always current, always finite.** Every visit shows the latest edition and marks what is new since the last read. Every edition has a visible end.
4. **Type does the work.** Hierarchy comes from typeface, size, weight and rules, not from boxes, shadows or icons.
5. **Nothing competes with reading.** No chrome, counters or prompts that pull attention away from the stories.

### Accessibility
- Assumed default, not yet confirmed by the owner: WCAG 2.2 AA contrast, full keyboard navigation, and `prefers-reduced-motion` respected.
