# Progress and test report

Version 0.1, 31 December 2026. "Tested" means that a check ran and passed. Anything else is said plainly.

## The 20 acceptance criteria

| # | Criterion | State | How it was checked |
|---|---|---|---|
| 1 | Installs with Docker Compose | Tested | Fresh installation in a Linux container host. GitHub Actions repeats it on every change. Not tried on Windows or macOS |
| 2 | Onboarding in English or Hindi | Tested | Browser |
| 3 | Create and update the life wheel | Tested | Browser |
| 4 | Discover and create goals | Tested | Browser, with the built-in questions |
| 5 | Records persist after a restart | Tested | Containers removed and started again |
| 6 | Daily updates change the analytics | Tested | Browser, and formulas in unit tests |
| 7 | Custom dashboard | Tested | Browser, with the keyboard only |
| 8 | Connect a supported AI provider | **Partly** | Adapters tested against stand-in servers with documented reply formats. No real provider was called, because this needs your key |
| 9 | Change provider and keep all data | Tested | Browser, with two stand-in providers |
| 10 | Core works without AI | Tested | Browser tests start without any AI |
| 11 | Create an agent without code | Tested | Browser |
| 12 | A scheduled agent makes a real briefing | Tested | A scheduled run with a real public feed, written by the built-in rules. The AI-written version used a stand-in provider |
| 13 | Sources can be checked | Tested | Links come from the feed, and links written by a model are removed |
| 14 | Review and take back permissions | Tested | Browser: the next run did not have the information |
| 15 | Export and restore | Tested | Browser: export, erase, restore. Also a whole-server backup and restore |
| 16 | No secrets in the repository | Tested | Pattern scan of files and history |
| 17 | Accounts are isolated | Tested | Backend tests in which another account tries to read, change and delete |
| 18 | Phone, tablet and desktop | Tested | Every page at three sizes in Chrome: no sideways scrolling, and automatic WCAG A and AA rules. Not tested on real phones or with a screen reader |
| 19 | Automated tests of critical journeys | Tested | See below |
| 20 | Documentation for independent deployment | **Partly** | The Compose, https and backup steps were followed. Steps for named clouds come from their documentation, without a real deployment |

## Tests

| Suite | Result |
|---|---|
| Backend (`pytest`) | 101 passed |
| Browser journeys against the installed containers | 11 passed |
| Every page: phone in Hindi, tablet in English, desktop in dark mode | 3 passed |
| Languages: 1,559 texts in both, with valid plurals | Passed |
| Type check, lint, migrations match the models | Passed (8 lint warnings, no errors) |
| Everything in one container with 512 MB of memory and half a processor | Worked, using 135 MB |

## Needs a key, an account or a person

- A real request to each AI provider.
- Weather from Open-Meteo, and email through a real mail server. Both were tested only with stand-ins or unit tests, as the build machine could not reach them.
- A real deployment on Render, Railway, Azure, AWS, Google Cloud or a Raspberry Pi.
- Private Google and Outlook calendar links. The calendar reader was tested with sample files.
- A review of the Hindi by a native editor, and the legal and clinical reviews in [legal-review.md](legal-review.md).

## What is built

| Area | State |
|---|---|
| Accounts, two-step sign-in, recovery codes, sessions, audit list | Built |
| Onboarding, life wheel, direction, goals, habits, check-ins | Built |
| Dashboards, calendar, journal, learning, money, logs, insights | Built |
| Weekly and monthly reviews, as PDF, Markdown and JSON | Built |
| Agent builder, 10 templates, schedules, sources, permissions, memory, import and export | Built |
| 14 types of AI provider, purposes, limits, backup provider, local only | Built |
| News, calendar links, weather, email, CSV | Built |
| Privacy Centre, retention, export, restore, nightly backups, erase, delete | Built |
| Other integrations, notifications in the browser, family sharing, voice | Not built. See the [backlog](08-backlog.md) |
