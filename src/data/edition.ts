// Mock edition. Every company, person and event here is invented for the prototype.

import type { Edition, SourcePost, Story } from './types'
import { SECTION_NAMES } from './types'

export type { Edition, SectionId, Side, SourcePost, Story, TimelineEntry, Video } from './types'
export { SECTION_NAMES } from './types'

const day = '2026-12-07'
const at = (time: string) => `${day}T${time}:00`


const lead: Story = {
  id: 'halcyon-open-weights',
  topic: 'Halcyon open model',
  timeline: [
    { when: 'Today', text: 'Weights published overnight. Early tests confirm the speed.' },
  ],
  article: { title: 'Halcyon-9: open weights at laptop speed', publisher: 'Halcyon blog', minutes: 7, url: 'https://example.com/articles/halcyon-open-weights' },
  why: 'If the scores hold, capable models stop being something you rent and become something you own.',
  debate: [
    { label: 'It changes pricing', text: 'The speed is confirmed, and the licence lets anyone ship it inside a product.' },
    { label: 'Wait for the numbers', text: 'The test set was public before training ended. One held-out run scored 9 points lower.' },
  ],
  section: 'ai',
  headline: 'Halcyon ships an open model that runs on a laptop, and nobody agrees what it means',
  summary:
    'The 9-billion-parameter release matches last year’s flagship systems on coding tests. Your timeline is split between “this changes pricing” and “wait for independent numbers”.',
  detail:
    'Halcyon published the weights overnight with a permissive licence and a claim of 38 tokens a second on a three-year-old laptop. Early testers confirm the speed. The disagreement is over quality: two people you follow reproduced the coding scores, one could not, and several point out the benchmark set was public before training ended.',
  voices: ['Maya Okafor', 'Dev Raman', 'Lin Zhao'],
  voiceCount: 14,
  postCount: 41,
  updatedAt: at('08:31'),
  image: {
    credit: 'Demo photo: Wikimedia Commons, CC BY-SA 4.0',
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a6/Laptop_computer.jpg/960px-Laptop_computer.jpg',
  },
  posts: [
    {
      name: 'Maya Okafor',
      handle: '@mayaokafor',
      time: '06:12',
      text: 'Ran Halcyon-9 on my 2023 laptop for an hour. 38 tok/s, no fan noise. It fixed a bug in our parser that I had been avoiding since October.',
    },
    {
      name: 'Dev Raman',
      handle: '@devraman',
      time: '07:48',
      text: 'Before anyone reprices their API: the eval set was on the open web in August. I get 9 points lower on a held-out version. Still good. Not magic.',
    },
    {
      name: 'Lin Zhao',
      handle: '@linzhao_ml',
      time: '08:31',
      text: 'The licence is the real story. You can ship this inside a product without asking anyone. That has not been true for a model this capable.',
    },
  ],
}

const secondaries: Story[] = [
  {
    id: 'meridian-price-cut',
    image: {
    credit: 'Demo photo: Wikimedia Commons, CC BY-SA 3.0',
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6b/Electric_Car_recharging.jpg/960px-Electric_Car_recharging.jpg',
  },
    article: { title: 'Meridian prices its entry EV below $20,000', publisher: 'The Ledger', minutes: 5, url: 'https://example.com/articles/meridian-price-cut' },
    why: 'A sub-$20,000 EV removes the last price argument for petrol in small cars.',
    debate: [
      { label: 'A real turning point', text: 'It is cheaper than any petrol car in its class today.' },
      { label: 'A price it cannot hold', text: 'Break-even needs about 600,000 cars a year. The best year so far was 310,000.' },
    ],
    section: 'business',
    headline: 'Meridian cuts its cheapest EV to $19,900 and dares rivals to follow',
    summary: 'The price undercuts every petrol car in its class. Analysts you follow doubt the margin survives a year.',
    detail:
      'Meridian Motors announced the cut on its earnings call, alongside a new battery plant that it says lowers pack costs by 22%. Shares in two rival carmakers fell in early trading. The sceptical view in your timeline is that the price only works at volumes Meridian has never reached.',
    voices: ['Priya Nair', 'Tomás Vidal'],
    voiceCount: 9,
    postCount: 23,
    updatedAt: at('08:05'),
    posts: [
      {
        name: 'Priya Nair',
        handle: '@priyanair',
        time: '07:20',
        text: '$19,900 is below the cheapest petrol hatchback in most markets. That is the line everyone said was five years out.',
      },
      {
        name: 'Tomás Vidal',
        handle: '@tvidal',
        time: '08:05',
        text: 'Did the maths on the call numbers. They need roughly 600k units a year from one plant for this to break even. Best year so far: 310k.',
      },
    ],
  },
  {
    id: 'rates-hold',
    image: {
    credit: 'Demo photo: Wikimedia Commons, CC BY-SA 4.0',
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/51/Seat_of_the_European_Central_Bank_and_Frankfurt_Skyline_at_dawn_20150422_1.jpg/960px-Seat_of_the_European_Central_Bank_and_Frankfurt_Skyline_at_dawn_20150422_1.jpg',
  },
    topic: 'Interest rates',
    timeline: [
      { when: 'March', text: 'Rates reach 4.25%. The bank promises an “extended period” on hold.' },
      { when: 'Today', text: 'Held again, but two of nine members vote to cut.' },
    ],
    article: { title: 'Rates held as two members vote to cut', publisher: 'The Ledger', minutes: 4, url: 'https://example.com/articles/rates-hold' },
    why: 'Loan and mortgage rates tend to move before the cut itself, so borrowing costs may start easing now.',
    debate: [
      { label: 'A cut is coming', text: 'Two members already voted to cut, and the “extended period” wording is gone.' },
      { label: 'Too early', text: 'Services inflation is still 5.1%.' },
    ],
    section: 'world',
    headline: 'Central bank holds at 4.25% and says a cut is “not far off”',
    summary: 'Two of nine members voted to cut now. Markets moved the first cut forward to February.',
    detail:
      'The decision was expected; the split vote was not. The governor’s statement dropped the phrase “for an extended period” that had appeared in every release since March. Economists in your timeline read that as a clear signal, with one dissenting that inflation in services is still too high.',
    voices: ['Hannah Weiss', 'Olu Adeyemi'],
    voiceCount: 8,
    postCount: 17,
    updatedAt: at('07:02'),
    posts: [
      {
        name: 'Hannah Weiss',
        handle: '@hweiss_econ',
        time: '06:40',
        text: '7–2 to hold. The two dissenters wanted a cut today. “Extended period” is gone from the statement. February is live.',
      },
      {
        name: 'Olu Adeyemi',
        handle: '@oluadeyemi',
        time: '07:02',
        text: 'Services inflation is 5.1%. I would not be celebrating yet.',
      },
    ],
  },
  {
    id: 'prompt-file-repo',
    image: {
    credit: 'Demo photo: Wikimedia Commons, CC0',
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7f/Code_on_computer_monitor_%28Unsplash%29.jpg/960px-Code_on_computer_monitor_%28Unsplash%29.jpg',
  },
    why: 'It is a cheap test of whether agent “tricks” are real or just noise in how we measure them.',
    debate: [
      { label: 'It works', text: 'Failed tasks fell from 31% to 17% over 200 runs.' },
      { label: 'It is a placebo', text: 'A file containing a soup recipe gave almost the same lift.' },
    ],
    section: 'ai',
    headline: 'A 40-line prompt file is the most argued-about repo of the week',
    summary: 'It claims to halve agent errors. Half your timeline says it works; the other half says it is a placebo.',
    detail:
      'The file is a set of plain instructions dropped into a coding agent’s project folder. It passed 30,000 stars in four days. Two engineers posted before-and-after runs showing fewer failed tasks; a third ran the same test with a file of nonsense and got a similar lift.',
    voices: ['Sam Carter', 'Aiko Tanaka'],
    voiceCount: 7,
    postCount: 14,
    updatedAt: at('08:22'),
    posts: [
      {
        name: 'Sam Carter',
        handle: '@samcarter',
        time: '07:55',
        text: 'Tried the prompt file on our monorepo. Failed tasks went from 31% to 17% over 200 runs. I do not fully understand why.',
      },
      {
        name: 'Aiko Tanaka',
        handle: '@aikotanaka',
        time: '08:22',
        text: 'Replaced the file with 40 lines of a soup recipe. Failures dropped to 20%. I think we are measuring “the agent reads something first”.',
      },
    ],
  },
  {
    id: 'port-strike',
    image: {
    credit: 'Demo photo: Wikimedia Commons, CC BY-SA 4.0',
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/38/Container_cranes_at_the_Port_of_Oakland.jpg/960px-Container_cranes_at_the_Port_of_Oakland.jpg',
  },
    topic: 'Port strike',
    timeline: [
      { when: '29 Nov', text: 'Dockers walk out after pay talks fail.' },
      { when: '3 Dec', text: 'Operators raise their offer to 9%. The union rejects it.' },
      { when: '6 Dec', text: 'A mediator is appointed.' },
      { when: 'Today', text: 'Day nine. Talks resume at 14:00 with 40 ships waiting.' },
    ],
    article: { title: 'Mediator named as port strike enters ninth day', publisher: 'Harbour Post', minutes: 6, url: 'https://example.com/articles/port-strike' },
    why: 'Fresh food is the first thing to run short, and prices follow within days.',
    section: 'world',
    headline: 'Port strike enters day nine; retailers warn of thin shelves by the weekend',
    summary: 'Talks resume this afternoon. Forty ships are waiting offshore.',
    detail:
      'The union wants a 14% rise over three years and limits on automated cranes; operators have offered 9%. Fresh food importers say stock runs short from Saturday. A mediator was appointed last night and both sides agreed to meet at 14:00.',
    voices: ['Rosa Marin'],
    voiceCount: 6,
    postCount: 12,
    updatedAt: at('06:15'),
    posts: [
      {
        name: 'Rosa Marin',
        handle: '@rosamarin',
        time: '06:15',
        text: 'Counted 40 vessels at anchor this morning, up from 26 on Friday. Mediator meets both sides at 2pm.',
      },
      {
        name: 'Ben Hollis',
        handle: '@benhollis',
        time: '05:50',
        text: 'We import citrus. We have four days of stock. After that I am telling supermarkets no.',
      },
    ],
  },
]

const ai: Story[] = [
  {
    id: 'agent-benchmarks',
    image: {
    credit: 'Demo photo: Wikimedia Commons, CC BY 2.0',
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b3/Datacenter_Server_Racks_%2822370909788%29.jpg/960px-Datacenter_Server_Racks_%2822370909788%29.jpg',
  },
    article: { title: 'We audited our own benchmark. A third of it is broken.', publisher: 'Circuit Weekly', minutes: 9, url: 'https://example.com/articles/agent-benchmarks' },
    why: 'Most agent rankings published this year relied on these scores.',
    section: 'ai',
    headline: 'Agent benchmarks are broken, says the team that built the most popular one',
    summary: 'A third of its tasks can be passed without doing the work.',
    detail:
      'The maintainers audited their own test set and found 34% of tasks accept answers that skip the hard step. They are withdrawing the leaderboard until a fixed version ships in January.',
    voices: ['Lin Zhao', 'Noor Haddad'],
    voiceCount: 5,
    postCount: 11,
    updatedAt: at('08:10'),
    posts: [
      {
        name: 'Noor Haddad',
        handle: '@noorhaddad',
        time: '08:10',
        text: 'Credit to them for auditing their own benchmark. 34% of tasks pass on shortcuts. Every agent score from this year needs an asterisk.',
      },
    ],
  },
  {
    id: 'lumen-self-review',
    why: 'Reviewing code, not writing it, is now the slow part of shipping.',
    section: 'ai',
    headline: 'Lumen’s coding assistant now reviews its own pull requests',
    summary: 'A second pass by a separate model catches about one bug in five, the company says.',
    detail:
      'The feature runs a different model over each change before a human sees it. Early users like the catch rate and dislike the extra two minutes per change.',
    voices: ['Sam Carter'],
    voiceCount: 4,
    postCount: 9,
    updatedAt: at('05:40'),
    posts: [
      {
        name: 'Sam Carter',
        handle: '@samcarter',
        time: '05:40',
        text: 'Self-review caught a real off-by-one for us yesterday. Also flagged six things that were fine. Net positive, barely.',
      },
    ],
  },
  {
    id: 'chip-export-rules',
    image: {
    credit: 'Demo photo: Wikimedia Commons, CC BY-SA 2.0',
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f9/Wafer_20110212.jpg/960px-Wafer_20110212.jpg',
  },
    article: { title: 'What the revised export rule covers', publisher: 'Circuit Weekly', minutes: 8, url: 'https://example.com/articles/chip-export-rules' },
    why: 'Teams buying mid-range hardware abroad may need a licence they did not need last week.',
    section: 'ai',
    headline: 'Chip export rules: what changed overnight',
    summary: 'The threshold now counts memory bandwidth, which pulls two mid-range accelerators into licensing.',
    detail:
      'The revised rule replaces a single performance number with a formula that includes memory bandwidth. Two widely used mid-range chips now need a licence for some destinations. The change takes effect in 30 days.',
    voices: ['Dev Raman', 'Hannah Weiss'],
    voiceCount: 5,
    postCount: 8,
    updatedAt: at('07:30'),
    posts: [
      {
        name: 'Dev Raman',
        handle: '@devraman',
        time: '07:30',
        text: 'Read all 61 pages so you do not have to. The headline change: memory bandwidth is in the formula now. Thread below.',
      },
    ],
  },
  {
    id: 'voice-cloning',
    image: {
    credit: 'Demo photo: Wikimedia Commons, CC BY-SA 2.0',
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a6/Neumann_U87_Condenser_Microphone_-_Studio_A%2C_In_Your_Ear_Studios.jpg/960px-Neumann_U87_Condenser_Microphone_-_Studio_A%2C_In_Your_Ear_Studios.jpg',
  },
    why: 'Three seconds is less audio than most people have already posted in public.',
    section: 'ai',
    headline: 'Voice cloning in three seconds, and the consent problem that comes with it',
    summary: 'A new open tool needs one short clip. Its authors shipped it without a watermark.',
    detail:
      'The tool reproduces a voice from a three-second sample. The authors say watermarking “is easily removed anyway”. Several researchers you follow argue that is not a reason to skip it.',
    voices: ['Aiko Tanaka'],
    voiceCount: 4,
    postCount: 7,
    updatedAt: at('04:55'),
    posts: [
      {
        name: 'Aiko Tanaka',
        handle: '@aikotanaka',
        time: '04:55',
        text: 'Cloned my own voice from a voicemail greeting. My mother could not tell. No watermark, no consent check. This should not ship like this.',
      },
    ],
  },
  {
    id: 'vector-db-thread',
    why: 'One change of order gave a 20-fold speed-up with no new hardware.',
    section: 'ai',
    headline: 'Why your vector database is slow',
    summary: 'A 22-post thread by Maya Okafor. The short answer: you are filtering after the search, not before.',
    detail:
      'The thread walks through three production setups and shows the same mistake in each. Moving the filter ahead of the search cut one team’s query time from 900 ms to 40 ms.',
    voices: ['Maya Okafor'],
    voiceCount: 1,
    postCount: 6,
    updatedAt: at('03:20'),
    posts: [
      {
        name: 'Maya Okafor',
        handle: '@mayaokafor',
        time: '03:20',
        text: 'Your vector search is not slow. Your filter is in the wrong place. Three real examples, with numbers. 1/22',
      },
    ],
  },
  {
    id: 'small-models-papers',
    why: 'Long memory on small models would make private, on-device assistants practical.',
    section: 'ai',
    headline: 'Small models, long memory: three papers people are passing around',
    summary: 'All three get million-token context out of models under 4 billion parameters.',
    detail:
      'The common idea is to compress old context into a small learned summary instead of keeping every token. Results are strong on retrieval and weaker on reasoning across the whole context.',
    voices: ['Lin Zhao', 'Noor Haddad'],
    voiceCount: 3,
    postCount: 5,
    updatedAt: at('02:10'),
    posts: [
      {
        name: 'Lin Zhao',
        handle: '@linzhao_ml',
        time: '02:10',
        text: 'Three papers this week, same trick: learned summaries of old context. Good for lookup. Do not expect it to reason over a whole codebase yet.',
      },
    ],
  },
  {
    id: 'sqlite-again',
    why: 'A reminder that simple tools go further than most architectures assume.',
    section: 'ai',
    headline: 'SQLite, again',
    summary: 'A satellite operator says it runs its whole ground system on one file.',
    detail: 'The post describes 11 years of telemetry in a single 80 GB database file, backed up by copying it.',
    voices: ['Ben Hollis'],
    voiceCount: 2,
    postCount: 2,
    updatedAt: at('01:30'),
    posts: [
      {
        name: 'Ben Hollis',
        handle: '@benhollis',
        time: '01:30',
        text: 'Eleven years of satellite telemetry. One SQLite file. Backup strategy: cp. I have nothing to add.',
      },
    ],
  },
]

const business: Story[] = [
  {
    id: 'kestrel-outage',
    topic: 'Kestrel outage',
    timeline: [
      { when: '6 Dec', text: 'A database migration fails and the app goes down.' },
      { when: '6 Dec', text: 'Kestrel says balances are safe and cards still work.' },
      { when: 'Today', text: 'Day two. The status page says “restoring from backup”.' },
    ],
    article: { title: 'Kestrel customers locked out of app for second day', publisher: 'The Ledger', minutes: 4, url: 'https://example.com/articles/kestrel-outage' },
    why: 'Three million people cannot see their balances, and the regulator wants answers by Friday.',
    section: 'business',
    headline: 'Kestrel Bank’s outage hits day two: cards work, the app does not',
    summary: 'A failed database migration locked 3 million customers out of mobile banking.',
    detail:
      'Kestrel says balances are safe and card payments are unaffected. Engineers in your timeline who have seen the status updates think the rollback itself failed. The regulator has asked for a report by Friday.',
    voices: ['Priya Nair', 'Sam Carter'],
    voiceCount: 7,
    postCount: 13,
    updatedAt: at('08:36'),
    image: {
    credit: 'Demo photo: Wikimedia Commons, CC BY-SA 4.0',
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/26/Banca_m%C3%B3vil.jpg/960px-Banca_m%C3%B3vil.jpg',
  },
    posts: [
      {
        name: 'Priya Nair',
        handle: '@priyanair',
        time: '08:36',
        text: 'Kestrel status page now says “restoring from backup”. That is not a phrase you use on day two unless the rollback failed.',
      },
      {
        name: 'Sam Carter',
        handle: '@samcarter',
        time: '07:10',
        text: 'Every engineer watching this is quietly checking when they last tested a restore.',
      },
    ],
  },
  {
    id: 'remote-first-mistake',
    why: 'Other companies watch public fights like this before changing their own office rules.',
    section: 'business',
    headline: 'Founder says remote-first “was a mistake”; staff reply in public',
    summary: 'The post drew 4,000 replies, including a dozen from current employees.',
    detail:
      'The chief executive of a 900-person software company wrote that remote work “cost us two years”. Employees answered with their own shipping records. The company has not announced any change to policy.',
    voices: ['Tomás Vidal'],
    voiceCount: 6,
    postCount: 10,
    updatedAt: at('06:48'),
    posts: [
      {
        name: 'Tomás Vidal',
        handle: '@tvidal',
        time: '06:48',
        text: 'A CEO blaming remote work for a slow roadmap, and his own staff replying with release dates. Read the replies, not the post.',
      },
    ],
  },
  {
    id: 'seed-rounds',
    why: 'Outside AI, raising a first round is as hard as it was two years ago.',
    section: 'business',
    headline: 'Seed rounds are back to 2021 sizes, with a third of the founders',
    summary: 'Median seed is $4.1m. The number of deals is down 64% from the peak.',
    detail:
      'New data from a venture database shows money concentrating in fewer companies, most of them AI. Outside AI, median seed size has not moved in two years.',
    voices: ['Olu Adeyemi'],
    voiceCount: 4,
    postCount: 9,
    updatedAt: at('05:15'),
    posts: [
      {
        name: 'Olu Adeyemi',
        handle: '@oluadeyemi',
        time: '05:15',
        text: 'Median seed $4.1m, same as 2021. Deal count down 64%. Strip out AI and nothing has recovered at all.',
      },
    ],
  },
  {
    id: 'ostra-robots',
    image: {
    credit: 'Demo photo: Wikimedia Commons, CC BY 4.0',
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d1/Automated_Storage_and_Retrieval_System.jpg/960px-Automated_Storage_and_Retrieval_System.jpg',
  },
    why: 'It is one of the largest automation plans announced with firm dates.',
    section: 'business',
    headline: 'Parcel giant Ostra to replace 4,000 sorting roles with robots by 2028',
    summary: 'No compulsory redundancies before 2027, the company says.',
    detail:
      'Ostra will automate 11 of its 30 sorting hubs. It is offering retraining for maintenance roles, of which there will be about 600.',
    voices: ['Rosa Marin'],
    voiceCount: 4,
    postCount: 8,
    updatedAt: at('04:30'),
    posts: [
      {
        name: 'Rosa Marin',
        handle: '@rosamarin',
        time: '04:30',
        text: '4,000 sorting jobs out, 600 maintenance jobs in. “Retraining” covers 15% of the people affected.',
      },
    ],
  },
  {
    id: 'four-day-week',
    article: { title: 'Four-day week: all 61 trial firms keep it', publisher: 'Harbour Post', minutes: 6, url: 'https://example.com/articles/four-day-week' },
    why: 'Eighteen months is long enough to rule out a honeymoon effect.',
    section: 'business',
    headline: 'The four-day week trial that nobody quit',
    summary: 'All 61 firms kept the schedule after 18 months.',
    detail:
      'Revenue rose 8% on average and sick days fell by a third. Critics note that firms volunteered, so the sample leans towards those it was likely to suit.',
    voices: ['Hannah Weiss'],
    voiceCount: 3,
    postCount: 6,
    updatedAt: at('03:05'),
    posts: [
      {
        name: 'Hannah Weiss',
        handle: '@hweiss_econ',
        time: '03:05',
        text: '61 of 61 firms kept the four-day week. Usual caveat: they chose to take part. Still a striking retention number.',
      },
    ],
  },
  {
    id: 'ad-prices',
    why: 'Falling ad prices squeeze the publishers and creators you follow.',
    section: 'business',
    headline: 'Ad prices fall for a third straight quarter',
    summary: 'Down 6% year on year as supply from short video keeps growing.',
    detail: 'Cheaper inventory helps small advertisers and hurts publishers that sell on reach.',
    voices: ['Tomás Vidal'],
    voiceCount: 2,
    postCount: 4,
    updatedAt: at('02:40'),
    posts: [
      {
        name: 'Tomás Vidal',
        handle: '@tvidal',
        time: '02:40',
        text: 'CPMs down 6% YoY, third quarter running. More video inventory than buyers.',
      },
    ],
  },
]

const world: Story[] = [
  {
    id: 'coalition-collapse',
    image: {
    credit: 'Demo photo: Wikimedia Commons, CC BY-SA 4.0',
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6d/190930_Plenarsaal_mit_Rednerpult_und_Regierungsbank.jpg/960px-190930_Plenarsaal_mit_Rednerpult_und_Regierungsbank.jpg',
  },
    topic: 'Coalition talks',
    timeline: [
      { when: '15 Oct', text: 'The election returns no majority.' },
      { when: '2 Nov', text: 'Three parties open formal talks.' },
      { when: 'Today', text: 'Talks collapse over a spending cap.' },
    ],
    article: { title: 'Coalition talks end without a government', publisher: 'Harbour Post', minutes: 5, url: 'https://example.com/articles/coalition-collapse' },
    why: 'Without a government there is no budget, and a new vote may not change the arithmetic.',
    section: 'world',
    headline: 'Coalition talks collapse after 53 days; a new election looks likely',
    summary: 'The smallest of the three parties walked out over the budget. A vote could come in March.',
    detail:
      'Negotiators had agreed on everything except a spending cap. The caretaker prime minister will address parliament at noon. Polls suggest a re-run would return a similar result.',
    voices: ['Rosa Marin', 'Olu Adeyemi'],
    voiceCount: 8,
    postCount: 15,
    updatedAt: at('08:15'),
    posts: [
      {
        name: 'Rosa Marin',
        handle: '@rosamarin',
        time: '08:15',
        text: 'Talks are over. 53 days, and it fell apart on a spending cap of 0.4% of GDP. PM speaks at noon.',
      },
      {
        name: 'Olu Adeyemi',
        handle: '@oluadeyemi',
        time: '07:58',
        text: 'Polling says a March election gives the same three parties the same arithmetic. Then what?',
      },
    ],
  },
  {
    id: 'shipping-levy',
    image: {
    credit: 'Demo photo: Wikimedia Commons, CC BY-SA 4.0',
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/72/Container_ship_Reecon_Whale_on_Black_Sea_near_Constan%C8%9Ba_Romania.jpg/960px-Container_ship_Reecon_Whale_on_Black_Sea_near_Constan%C8%9Ba_Romania.jpg',
  },
    article: { title: 'Shipping to pay for carbon from 2029', publisher: 'The Ledger', minutes: 5, url: 'https://example.com/articles/shipping-levy' },
    why: 'It is the first global carbon price applied to a whole industry.',
    section: 'world',
    headline: 'Shipping emissions levy agreed after a decade of talks',
    summary: 'Ships will pay $100 a tonne of carbon from 2029.',
    detail:
      'Sixty-three countries voted in favour. Revenue goes to a fund for cleaner fuels and for states most exposed to rising seas. Three large flag states abstained.',
    voices: ['Hannah Weiss'],
    voiceCount: 5,
    postCount: 9,
    updatedAt: at('06:30'),
    posts: [
      {
        name: 'Hannah Weiss',
        handle: '@hweiss_econ',
        time: '06:30',
        text: 'First global carbon price on any industry. $100/tonne from 2029. Ten years of meetings for one number.',
      },
    ],
  },
  {
    id: 'reservoir',
    topic: 'Water rationing',
    timeline: [
      { when: 'Dec 2025', text: 'The reservoir stands at 61%.' },
      { when: 'September', text: 'A second rainy season fails.' },
      { when: 'Today', text: 'Level at 18%. Rationing starts Thursday.' },
    ],
    why: 'Four million people depend on it, and the next rains are months away.',
    section: 'world',
    headline: 'Satellite images show the reservoir at 18% as rationing begins',
    summary: 'Water will run for six hours a day in the capital from Thursday.',
    detail:
      'The reservoir supplies four million people and was at 61% this time last year. Officials blame two failed rainy seasons and leaks that lose a third of supply.',
    voices: ['Ben Hollis'],
    voiceCount: 4,
    postCount: 6,
    updatedAt: at('07:44'),
    image: {
    credit: 'Demo photo: Wikimedia Commons, CC BY-SA 2.0',
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/85/Low_water_levels_at_Grimwith_Reservoir_-_geograph.org.uk_-_3753741.jpg/960px-Low_water_levels_at_Grimwith_Reservoir_-_geograph.org.uk_-_3753741.jpg',
  },
    posts: [
      {
        name: 'Ben Hollis',
        handle: '@benhollis',
        time: '07:44',
        text: 'Same reservoir, December last year and yesterday. 61% to 18%. Rationing starts Thursday.',
      },
    ],
  },
  {
    id: 'heatwave-schools',
    image: {
    credit: 'Demo photo: Wikimedia Commons, CC BY-SA 4.0',
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a2/Empty_classroom_2020.jpg/960px-Empty_classroom_2020.jpg',
  },
    why: 'About 2.3 million pupils are out of class with no end date.',
    section: 'world',
    headline: 'Heatwave closes schools across three provinces',
    summary: 'Temperatures passed 44°C for a fifth day.',
    detail: 'About 2.3 million pupils are affected. Classes move online where connections allow.',
    voices: ['Noor Haddad'],
    voiceCount: 3,
    postCount: 7,
    updatedAt: at('04:10'),
    posts: [
      {
        name: 'Noor Haddad',
        handle: '@noorhaddad',
        time: '04:10',
        text: 'Fifth day above 44°C. Schools shut in three provinces. My cousins are doing lessons by voice note.',
      },
    ],
  },
  {
    id: 'privacy-ruling',
    article: { title: 'Court rules against “pay or consent”', publisher: 'The Ledger', minutes: 6, url: 'https://example.com/articles/privacy-ruling' },
    why: 'Expect new sign-in screens on big social and news apps by June.',
    section: 'world',
    headline: 'Explainer: what the new data-privacy ruling changes for apps you use',
    summary: '“Pay or consent” banners are out. Apps get six months to offer a free option without tracking.',
    detail:
      'The court found that charging to avoid tracking is not free consent. Expect new sign-in screens on large social and news apps by June.',
    voices: ['Aiko Tanaka'],
    voiceCount: 3,
    postCount: 5,
    updatedAt: at('03:35'),
    posts: [
      {
        name: 'Aiko Tanaka',
        handle: '@aikotanaka',
        time: '03:35',
        text: 'Plain version of the ruling: you cannot be asked to pay to not be tracked. Six months to comply.',
      },
    ],
  },
  {
    id: 'election-observers',
    why: 'Under three points separate the top two going into the run-off.',
    section: 'world',
    headline: 'Observers report a calm first round',
    summary: 'Turnout was 58%. The run-off is on 21 December.',
    detail: 'No candidate passed 50%. The top two are separated by under three points.',
    voices: ['Rosa Marin'],
    voiceCount: 2,
    postCount: 3,
    updatedAt: at('01:50'),
    posts: [
      {
        name: 'Rosa Marin',
        handle: '@rosamarin',
        time: '01:50',
        text: 'Quiet night. 58% turnout, no incidents reported by observers. Run-off 21 Dec.',
      },
    ],
  },
]

const today: Edition = {
  updatedAt: at('08:40'),
  nextRefreshAt: at('09:10'),
  defaultLastReadAt: at('07:10'),
  postCount: 250,
  peopleCount: 71,
  lead,
  secondaries,
  sections: [
    { id: 'ai', name: SECTION_NAMES.ai, shortName: 'AI & Tech', stories: ai },
    { id: 'business', name: SECTION_NAMES.business, shortName: 'Business', stories: business },
    { id: 'world', name: SECTION_NAMES.world, shortName: 'World', stories: world },
  ],
}

export function allStories(e: Edition): Story[] {
  return [e.lead, ...e.secondaries, ...e.sections.flatMap((s) => s.stories)]
}

// The post on X. The demo edition has no real posts, so it gets a placeholder link.
export function postUrl(post: SourcePost): string {
  return post.url ?? `https://example.com/posts/${post.handle.slice(1)}-${post.time.replace(':', '')}`
}

// ---------- A second edition, 30 minutes later, to show how followed stories update ----------

const NEXT_PATCHES: Record<string, Partial<Story>> = {
  'port-strike': {
    headline: 'Port strike ends on day nine with an 11% deal',
    summary: 'The union accepted 11% over three years. Ships start unloading tonight.',
    update: 'Deal reached. The union accepted 11% over three years, and ships start unloading tonight.',
    timeline: [{ when: 'Today, 09:02', text: 'The union accepts 11% over three years. Unloading starts tonight.' }],
    concluded: true,
    postCount: 31,
    voiceCount: 11,
    updatedAt: at('09:02'),
  },
  'kestrel-outage': {
    update: 'The app is back for about half of customers. Kestrel says everyone will be restored by noon.',
    timeline: [{ when: 'Today, 08:58', text: 'The app returns for about half of customers.' }],
    postCount: 19,
    updatedAt: at('08:58'),
  },
  'halcyon-open-weights': {
    update: 'A second independent test matched the coding scores on a held-out set.',
    timeline: [{ when: 'Today, 09:05', text: 'A second independent test matches the coding scores.' }],
    postCount: 52,
    updatedAt: at('09:05'),
  },
}

function patchStory(story: Story): Story {
  const patch = NEXT_PATCHES[story.id]
  if (!patch) return story
  return { ...story, ...patch, timeline: [...(story.timeline ?? []), ...(patch.timeline ?? [])] }
}

const next: Edition = {
  ...today,
  updatedAt: at('09:10'),
  nextRefreshAt: at('09:40'),
  postCount: 281,
  lead: patchStory(today.lead),
  secondaries: today.secondaries.map(patchStory),
  sections: today.sections.map((section) => ({ ...section, stories: section.stories.map(patchStory) })),
}

// A desk for the demo: the day's AI stories as a desk would show them, with how widely each is discussed.
const DESK_SHAPE: Record<string, { section: string; pulse: number; places: { name: string; count: number }[] }> = {
  'agent-benchmarks': { section: 'research', pulse: 5, places: [{ name: 'Reddit', count: 14 }, { name: 'X', count: 11 }, { name: 'Hacker News', count: 6 }, { name: 'YouTube', count: 3 }] },
  'lumen-self-review': { section: 'tools', pulse: 4, places: [{ name: 'X', count: 9 }, { name: 'Reddit', count: 7 }, { name: 'Hacker News', count: 4 }] },
  'voice-cloning': { section: 'tools', pulse: 4, places: [{ name: 'YouTube', count: 6 }, { name: 'Reddit', count: 5 }, { name: 'X', count: 4 }] },
  'vector-db-thread': { section: 'tools', pulse: 2, places: [{ name: 'Hacker News', count: 5 }, { name: 'X', count: 2 }] },
  'sqlite-again': { section: 'tools', pulse: 2, places: [{ name: 'Hacker News', count: 7 }] },
  'small-models-papers': { section: 'research', pulse: 3, places: [{ name: 'Reddit', count: 6 }, { name: 'X', count: 5 }] },
  'chip-export-rules': { section: 'policy', pulse: 3, places: [{ name: 'News sites', count: 8 }, { name: 'X', count: 3 }] },
}
const onDesk = (id: string): Story => ({ ...ai.find((story) => story.id === id)!, ...DESK_SHAPE[id] })

export const DEMO_DESK: DeskInfo = {
  id: 'ai',
  name: 'AI',
  about: 'New models, tools and research in AI.',
  topics: ['AI model releases', 'AI coding agents', 'AI research papers'],
  limit: 10,
  hour: 6,
  sections: [],
  updatedAt: at('06:00'),
  error: null,
}

const demoDesk: Edition = {
  desk: { id: 'ai', name: 'AI', days: 1 },
  updatedAt: at('06:00'),
  nextRefreshAt: `2026-12-08T06:00:00`,
  defaultLastReadAt: at('05:00'),
  postCount: 138,
  // For a desk this counts the platforms searched.
  peopleCount: 5,
  lead: onDesk('agent-benchmarks'),
  secondaries: [onDesk('lumen-self-review'), onDesk('voice-cloning')],
  sections: [
    { id: 'tools', name: 'Releases & tools', shortName: 'Tools', stories: [onDesk('vector-db-thread'), onDesk('sqlite-again')] },
    { id: 'research', name: 'Research', shortName: 'Research', stories: [onDesk('small-models-papers')] },
    { id: 'policy', name: 'Policy', shortName: 'Policy', stories: [onDesk('chip-export-rules')] },
  ],
  more: [
    { headline: 'An open speech model reaches real-time on a laptop', summary: 'Early tests put it within reach of hosted services for English.' },
    { headline: 'Two labs publish the prompts behind their coding agents', summary: 'Readers are comparing how each handles long tasks.' },
    { headline: 'A university drops its ban on AI tools in coursework', summary: 'Assessment moves to oral exams and supervised writing.' },
  ],
}

// ?demo=next previews the 09:10 edition. The real app will simply receive the next edition.
export const isNextEdition = new URLSearchParams(window.location.search).get('demo') === 'next'

/** The edition on screen. It starts as the demo and is replaced at startup when the local server has a real one. */
export let edition: Edition = isNextEdition ? next : new URLSearchParams(window.location.search).get('desk') === 'ai' ? demoDesk : today

/** 'demo': invented stories. 'live': from your timeline. 'empty': the server is running but has no edition yet. */
export let source: 'demo' | 'live' | 'empty' = 'demo'

/** The demo is on screen because the local server did not answer, not because it was asked for. */
export let serverDown = false
export function setServerDown() {
  serverDown = true
}

/** X ended the collector's session. */
export let signedOut = false

/** A desk as the server lists it: one topic followed across platforms, with its own edition. */
export interface DeskInfo {
  id: string
  name: string
  about: string
  topics: string[]
  /** The most stories one edition shows. */
  limit: number
  /** The hour of the day by which the day's edition is made. */
  hour: number
  sections: { id: string; name: string; about: string; on: boolean }[]
  updatedAt: string | null
  error: string | null
}

/** The desk this page shows, from ?desk=<id>. Null means the X timeline. */
export const deskId = new URLSearchParams(window.location.search).get('desk')

/** The reader's desks, for the switcher. The demo has one, so desks can be seen before anything is connected. */
export let desks: DeskInfo[] = [DEMO_DESK]

export function setDesks(list: DeskInfo[]) {
  desks = list
}

export function setLiveEdition(live: Edition | null, isSignedOut: boolean) {
  source = live ? 'live' : 'empty'
  // The server answered, so the demo's desk has no place here even when the list of desks did not load.
  if (desks[0] === DEMO_DESK) desks = []
  signedOut = isSignedOut
  if (live) edition = live
}

/** A section's name as the reader set it. Falls back to the built-in names for older editions and the demo. */
export function sectionName(id: string): string {
  return edition.sections.find((section) => section.id === id)?.name ?? SECTION_NAMES[id] ?? id
}
