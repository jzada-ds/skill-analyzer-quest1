<a href="brag-output/brag.mp4"><img src="docs/images/video-preview.webp" width="100%" alt="Joby in 24 seconds. I built a bot to find me a job, and it gave me a 60 out of 100. I send a job, five judges score it, every line of the CV has a source, and a weekly report tells me what to learn next"></a>

**[Full video with sound](brag-output/brag.mp4)** (MP4, 24 seconds). Music: [Sascha Ende](https://ende.app), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

![Joby: send a job, get an honest score and a CV where every line has a source. Plus a weekly report of what the market asks for and what to learn next](docs/images/cover.png)

# Joby

An automated job-search assistant I built for my own search for a student position: **n8n** (self-hosted in
Docker), **Claude**, **Airtable**, **Google Drive / Docs / Gmail** and a **Telegram bot**.
My entry for Quest 1, *Skill Analyzer*, of the Place-IL AI Playground.

It collects jobs in both ways the quest describes, automatically and by hand:

- **Flow A, automatic:** on a schedule, it collects student postings from job boards, job sites and my job-alert emails.
- **Flow B, by hand:** I send a job to the Telegram bot, as a link or as pasted text, with `/tailor`.

Both flows use the same analysis, the same profile and the same database, and jobs in my fields from both count in the same
**weekly report**: top 3 skills, 2–3 gaps with a learning plan, and one task.

**What I added beyond the quest:** for a job I send, the bot also answers with a match score, the main gaps, and a one-page CV
for that job (Google Doc + PDF), written only from verified facts about me.

**Contents:** [How it works](#how-it-works) · [Where the data comes from](#where-the-data-comes-from) · [Sample output](#sample-output) · [Tools and why](#tools-and-why) ·
[My decisions](#my-decisions) · [How Claude is used](#how-claude-is-used) ·
[Conditions, duplicates, saved data](#conditions-duplicates-saved-data) ·
[When something fails](#when-something-fails) · [Security and privacy](#security-and-privacy) ·
[Workflows](#workflows) · [Costs](#costs) · [Limits](#limits) · [Running it](#running-it)

## How it works

![How Joby works. Automatic trigger: on a schedule, job sources are filtered to new student jobs. Trigger by hand: I send a job to the Telegram bot with /tailor. Both go through the same scoring: Claude lists the requirements, and five judges compare them with my profile. Results are saved in Airtable. Once a week, skills and gaps become a report. For /tailor, the CV is written, fact-checked, fitted to one page and sent as a Google Doc and a PDF. Everything arrives on Telegram](docs/images/how-it-works.png)

| Stage of the quest | Flow A (automatic) | Flow B (by hand, `/tailor`) |
|---|---|---|
| **Trigger:** collect job requirements | `07 - collect postings`, twice a week: public job boards of companies that fit me, job sites, and my job-alert emails | `03 - telegram bot`: a link or pasted text, one job per message, or a one-tap `/tailor_<id>` from a suggestion |
| **Brain:** analyze | `05 - score posting` scores each posting; `08 - weekly report` builds the market map and the gap analysis | The same `05` scores the posting, and `08` counts it in the same market map. My addition: `04 - tailor` chooses projects, writes the CV and checks it |
| **Action:** save and notify | Airtable (postings, skill demand per week, learning plan with a status), suggestions and the weekly report on Telegram | The same Airtable tables and the same weekly report, plus a Telegram reply with the CV (Google Doc + PDF) |

Reading the Gmail job alerts works on my real mailbox: in a live check on 10 December, 23 emails gave 88 job links. 11 had a
title that is not a student role, and of the 60 job pages opened to find a missing title, one was a student role. Everything else was
left out before any Claude call.

The profile both flows compare against is built by `02 - profile build`: Claude merges my CV, my public GitHub
repos and my site into a list of experience and skills, each with **where the evidence is**. This is what
separates a *real gap* (no evidence anywhere) from a *hidden strength* (on GitHub, missing from the CV).

### `/tailor`, step by step

1. **Posting:** a Greenhouse or Lever link is read through the board's public API; other links are fetched
   and cleaned; pasted text is used as is. A page that cannot be read → the bot asks me to paste the text.
2. **My facts:** `CV - master` (a Google Doc) plus the profile in Airtable.
3. **Score:** Sonnet lists the posting's requirements once. Then 5 Haiku calls judge each requirement as
   Met / Partial / Missing, each on its own. The score is the mean of the 5, the recommendation
   (Apply / Stretch / Skip) is their majority.
4. **Projects:** the same 5 calls vote for the 2 projects that fit the job best. Code swaps a project of my
   CV only when at least 4 of 5 chose the other one and it leads by at least 2 votes.
5. **Write:** Sonnet writes the CV; every line names the facts it comes from.
6. **Check:** Haiku checks every line against those facts. An unsupported line is removed
   or replaced by the wording of my own CV, and the reply says so.
7. **One page:** code measures the CV line by line before any document is made, and plans the smallest change
   that makes it fit. Every edited line is checked again.
8. **Document:** HTML → Google Doc → exact layout through the Docs API → PDF, whose pages are counted.
9. **Reply and save:** Telegram message + PDF; the posting, its requirements and the CV's sources go to Airtable.

## Where the data comes from

| Source | What is read |
|---|---|
| **Company job boards** | The public boards of companies that fit me, on [Greenhouse](https://www.greenhouse.com), [Lever](https://www.lever.co), [SmartRecruiters](https://www.smartrecruiters.com) and [Comeet](https://www.comeet.com) |
| **Job sites** | [ApplyTLV](https://applytlv.com), [StartupJobs](https://www.startupjobs.co.il), [WorkFinder](https://workfinder.co.il/jobs/students) (students), [ShukShuk](https://shukshuk.co.il/he/jobs?city=Haifa) (Haifa) |
| **Venture funds' job boards** | [Viola](https://careers.viola-group.com/jobs), [TLV Partners](https://jobs.tlv.partners/jobs), [Vertex Israel](https://jobs.vertexventures.co.il/jobs) |
| **Job-alert emails** | Alerts I set up on sites such as AllJobs and LinkedIn, read from one Gmail label |
| **What I send** | Any link or pasted text, with `/tailor`; a new company or site to follow, with `/add` |
| **About me** | My CV (a Google Doc), my public [GitHub](https://github.com/jzada-ds) repos and my personal site |

## Sample output

From real runs.

<table>
<tr><th>The answer to /tailor: score, gaps, what changed, and the CV</th><th>The weekly report</th></tr>
<tr>
<td valign="top"><img src="docs/images/telegram-tailor.png" alt="The bot's reply to /tailor, with the tailored CV as a PDF"></td>
<td valign="top"><img src="docs/images/telegram-weekly-report.png" alt="The weekly report on Telegram"></td>
</tr>
</table>

**The knowledge base in Airtable:** every skill with its status in my profile (Gap / In CV / Hidden strength), what
proves it, and a learning status.

![The Skills table in Airtable](docs/images/airtable-skills.png)

The weekly report above is the first real one. Postings read since then mark soft skills ("Analytical ability") apart, so
they no longer enter the score or the market map. A second message holds the learning plan: topics, a mini-project built on
something I already made, and links.

## Tools and why

| Tool | Used for | Why this one |
|---|---|---|
| **n8n**, self-hosted in Docker | All the automation | Free to run, my data stays on my computer, and it let me learn Docker, REST APIs, OAuth and scheduling |
| **Claude Sonnet** | Reading postings, writing the CV, gap analysis, web search for resources | The steps where quality of writing and reasoning matters |
| **Claude Haiku** | The 5 judgments, the fact check, grouping skill names | Cheap enough to ask 5 times and take the agreement instead of trusting one answer |
| **Airtable** | The knowledge base | Linked tables (posting → requirement → skill → experience), an API, and a board where I change a skill's status by hand |
| **Telegram** | Commands in, reports out | One place for both directions, on my phone |
| **Google Docs / Drive** | CV source, tailored CVs, backups | I can edit the tailored CV before sending it |
| **Gmail** (read-only) | Job alerts from sites such as AllJobs and LinkedIn | The sites search for me, and the alert email already holds the links |
| **GitHub API** | My projects | Evidence an employer can open |

## My decisions

Choices I made along the way, most of them after a real run gave a result I did not like.

1. **Five judges instead of one answer.** The same posting got a different score on every run. Now the
   requirements are extracted once and saved, and 5 independent calls judge them. On two postings, 5 runs
   each, the spread fell from 4–9 points to 3–4, with the same recommendation every time.
2. **No source, no line.** A tailored CV is worthless if it invents something. Every line cites its facts, a
   second model checks it, and a line without support does not reach the document.
3. **Measure the page before making it.** The first version shortened the CV in blind rounds until it fit, and cut
   too much. Now code calculates the real line breaks and asks only for the edits that save a line.
4. **Projects follow the job, in words I approved.** A project that is not on my main CV can come in only
   with a text I ticked as approved in Airtable.
5. **Score only what a profile can show.** Availability, shifts and clearance are listed under "check
   yourself", and soft skills are listed but not scored.
6. **Distance from home counts.** I live in Haifa. Distance lowers a job's place in the suggestions, not its match score; hybrid
   jobs lose less, remote jobs lose nothing, and other jobs over 110 km away are not suggested.
7. **Long polling instead of a webhook.** n8n asks Telegram for messages, so nothing on my computer is open to
   the internet, and messages wait up to 24 hours if it is off.
8. **Workflows as code.** Every workflow except the schema (01) is generated from small `.js` files by a Python builder, so the logic can be
   read, compared and tested outside the n8n editor.

## How Claude is used

Ten different prompts, all in [PROMPTS.md](PROMPTS.md) exactly as they are in the code.

- **Structured output:** nine of the ten return JSON by a schema the API enforces. The tenth (web search) returns fixed-format
  lines that code parses.
- **Code decides, Claude judges:** scores, thresholds, votes, page length and what is written to the database are
  calculated in code. Claude's answers are validated: an unknown skill, project or source is dropped.
- **Against invented facts:** sources for every CV line, a separate check, and learning links kept only if
  they really appeared in the search results.
- **Against bias from order:** each judge gets the requirements and the projects in its own random order.

## Conditions, duplicates, saved data

Most of the logic is in Code nodes, so the canvas shows few IF nodes. This is where to look:

| What | Where (workflow → node) | Rule |
|---|---|---|
| Only student and intern roles in Israel | 07 → `Pick new jobs`, `Clean postings` | By title and place, before anything is paid for. An alert email without the job's title → the title on the job's page |
| Only my fields, not too far | 07 → `Build suggestions` | Field and place from the posting; ordered by score × distance |
| **Same posting twice** | 07 → `Pick new jobs`, 04 → `Find posting` | The same job link always gives the same `unique_key`, whether it came from a board, a site, an email or `/tailor` |
| **Same text analyzed twice** | 05 → `Plan cache`, `Saved?` | Requirements are reused while the hash of the posting's text is unchanged |
| **Profile rebuilt for nothing** | 02 → `Something new` | On the weekly run, Claude is called only if the CV, a README or the site changed |
| Same company or site added twice | 09 → `Plan add` | Checked against `Target Companies` and `Job Sites` |
| Same report week twice | 08 → `Plan writes` | Updates that week's rows instead of adding |
| Link, text or saved posting | 04 → `Read input` | Three paths that meet in `Clean posting` |
| CV too long / short / right | 04 → `Plan fit`, `Page check` | Claude is called only if an edit is needed |
| Only me | 03 → `Route` | Any other chat gets no answer |

**Saved in Airtable (10 tables):** `Users` (settings), `Experience`, `Skills` (evidence, learning plan, and a status:
To learn / In progress / Done), `Job Postings`, `Job Requirements`, `Tailored CVs`, `Target Companies`, `Job Sites`,
`Weekly Skill Demand` (a snapshot per week, for trends) and `Weekly Reports`. A skill I mark as Done
stops being a gap in the next report.

`10 - monthly cleanup` removes old rows: requirements after 60 days, postings after 180. Postings with a tailored CV are
never touched.

## When something fails

| Failure | What happens |
|---|---|
| A service does not answer | Reads and writes to Airtable, Google, Telegram and GitHub are tried 3 times; Claude calls twice, 5 seconds apart |
| Claude declines or the answer is cut | Sonnet calls have a fallback model on the API side; every answer's stop reason is checked before it is used |
| One of the 5 judges fails | It is left out; with fewer than 3 usable answers the run stops instead of giving a weak score |
| A job page or a whole site is down | The rest of the run continues, and the message lists what could not be read |
| Web search for resources fails | The weekly report still goes out and says the links are missing |
| **A workflow stops** | `90 - error alert` sends me the workflow, the step and the error on Telegram, with anything that looks like the bot's token masked |
| The bot loses the network | The next minute tries again, with no alert. If it fails *after* my message arrived, I get one |
| A command fails in the middle | The bot confirms a message before handling it, so a paid command never runs twice by itself |
| **Data is lost** | `11 - weekly backup` saves all the tables to a private Drive folder. The new file is read back and compared; only then do older backups go to Drive's trash. If it is not complete, nothing is deleted and I get an alert |
| A cleanup goes wrong | `10` stops without deleting if it is about to remove more than 3,000 rows |

Tested live: a `/tailor` run that was made to fail sent its alert, and a backup that was damaged on purpose stopped, kept the good
backup and sent an alert. Restoring a backup into Airtable is manual.

## Security and privacy

- API keys live only in n8n's encrypted credential store. The workflow files hold credential names and ids, never a key.
- The bot's token is also in a git-ignored file, mounted read-only (n8n's Telegram node cannot do long polling).
- n8n listens on localhost only. There is no webhook and no public address.
- The bot answers only my chat id, which is kept in Airtable and not in the code.
- Gmail access is read-only, and the workflow reads only the `job-alerts` label.
- My CV files, `.env` and `secrets/` are git-ignored.

## Workflows

| File | What it does | Runs |
|---|---|---|
| [01 - build airtable schema](workflows/01-build-airtable-schema.json) | Creates the missing tables and fields; safe to run again | By hand |
| [02 - profile build](workflows/02-profile-build.json) | CV + GitHub + site → skills with evidence. A new project gets a draft CV text for my approval | Sunday 11:30 |
| [03 - telegram bot](workflows/03-telegram-bot.json) | Receives commands and starts 04 or 09 | Every minute |
| [04 - tailor](workflows/04-tailor.json) | Flow B: a job I send → score → tailored CV → Airtable | `/tailor` |
| [05 - score posting](workflows/05-score-posting.json) | The match score | Called by 04 and 07 |
| [06 - suggest companies](workflows/06-suggest-companies.json) | Claude suggests companies that fit me; code keeps those with a working public job board and jobs in Israel | 1st of the month, 12:00 |
| [07 - collect postings](workflows/07-collect-postings.json) | Flow A: new student roles → score → Airtable → suggestions on Telegram | Sunday + Wednesday 12:00 |
| [08 - weekly report](workflows/08-weekly-report.json) | Both flows: market map, gaps, learning plan, one task | Sunday 12:15, after 07 |
| [09 - add company](workflows/09-add-company.json) | Finds the job board behind a careers page, or adds a job site | `/add <link>` |
| [10 - monthly cleanup](workflows/10-monthly-cleanup.json) | Deletes old postings and requirements | 1st of the month, 13:00 |
| [11 - weekly backup](workflows/11-weekly-backup.json) | All the tables → one checked file on Drive | Sunday 13:00 |
| [90 - error alert](workflows/90-error-alert.json) | Telegram alert when one of 02–11 fails | On failure |

<details>
<summary><b>Screenshots of each workflow</b></summary>

**04 - tailor**
![04 - tailor](docs/images/04-tailor.png)
**05 - score posting**
![05 - score posting](docs/images/05-score-posting.png)
**07 - collect postings**
![07 - collect postings](docs/images/07-collect-postings.png)
**08 - weekly report**
![08 - weekly report](docs/images/08-weekly-report.png)
**03 - telegram bot**
![03 - telegram bot](docs/images/03-telegram-bot.png)
**02 - profile build**
![02 - profile build](docs/images/02-profile-build.png)
**06 - suggest companies**
![06 - suggest companies](docs/images/06-suggest-companies.png)
**09 - add company**
![09 - add company](docs/images/09-add-company.png)
**10 - monthly cleanup**
![10 - monthly cleanup](docs/images/10-monthly-cleanup.png)
**11 - weekly backup**
![11 - weekly backup](docs/images/11-weekly-backup.png)
**90 - error alert**
![90 - error alert](docs/images/90-error-alert.png)
**01 - build airtable schema**
![01 - build airtable schema](docs/images/01-build-airtable-schema.png)

</details>

## Costs

Measured on real runs (Claude API): `/tailor` $0.07–0.12, a new posting's score about $0.03, the weekly report about
$0.14, a profile build about $0.17. Every `/tailor` reply, suggestion message and weekly report states its own cost.

## Limits

- n8n runs on my computer, so a scheduled run is missed if the computer is off. A calendar reminder makes sure it is on.
- Pages drawn only by JavaScript often cannot be read. The bot then asks for the text.

## Running it

Requirements: Docker Desktop, Python 3, and accounts for Anthropic, Airtable, Google Cloud (Drive, Docs and Gmail APIs,
OAuth client), GitHub and a Telegram bot.

```bash
cp .env.example .env              # then set N8N_ENCRYPTION_KEY to a random 32+ character string
docker compose up -d              # n8n on http://localhost:5678 (localhost only)
```

1. Open n8n, create the owner account, and add the credentials (Anthropic, Airtable, Google Drive, Google Docs,
   Gmail read-only, Telegram, GitHub).
2. Put the bot token in `secrets/telegram_bot_token`.
3. Set your own Airtable base id and credential ids in the builders, then build, import and publish a workflow:

```bash
python src/tailor/build_tailor.py workflows/04-tailor.json
docker exec skill-analyzer-n8n n8n import:workflow --input=/workflows/04-tailor.json
docker exec skill-analyzer-n8n n8n publish:workflow --id=tailor04FlowB001
```

```
workflows/        the 12 n8n workflows (02-11 and 90 are generated from src/)
docs/images/      screenshots and the video preview
brag-output/      the video, its poster and its source
src/
  bot/            03 - telegram bot
  profile_build/  02 - profile build
  tailor/         04 - tailor, 90 - error alert (posting_tools.js is shared with 07)
  score/          05 - score posting
  flow_a/         06 - suggest companies, 07 - collect postings, 09 - add company
  report/         08 - weekly report
  cleanup/        10 - monthly cleanup
  backup/         11 - weekly backup
  common/         shared builder helpers and the profile nodes
  cv/             the CV renderer and the one-page layout model
```

### Following a company or a job site

Send the bot `/add <link>` with a careers page, one of the company's jobs, or a job site's list. `09 - add company` looks for
the company's job board (Greenhouse, Lever, SmartRecruiters or Comeet) in the link, on the page, or by the company's name.
A page with job links and no known board is added as a job site. If the page has no links to read, nothing is saved and
the reply says so.
