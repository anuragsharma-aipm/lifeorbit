# User journeys

## First run (self-hoster)
```mermaid
journey
  title From clone to first day
  section Install
    Copy the example settings: 4: Owner
    Start Docker Compose: 4: Owner
  section Setup wizard
    Pick language and create the administrator: 5: Owner
    Check database and worker status: 5: Owner
    Connect AI or skip: 4: Owner
  section Onboarding
    Say what they would like to change: 5: Owner
    Rate life areas: 4: Owner
    See a personal command centre: 5: Owner
```

## Someone with no goals
```mermaid
flowchart LR
  A[I do not know where to begin] --> B[Find My Direction]
  B --> C{AI connected?}
  C -- yes --> D[One adaptive question at a time]
  C -- no --> E[Seven guided questions]
  D --> F[Draft plan from vision to this week]
  E --> F
  F --> G[Edit, keep or remove each goal]
  G --> H[Approve] --> I[Goals become active]
```

## Daily rhythm (under two minutes)
```mermaid
flowchart LR
  M[Start my day: mood, energy, three priorities, intention] --> D[Stay on track: tick, log, move]
  D --> E[Close my day: six short questions, all optional]
  E --> S[Day summary] --> M
```

## After a gap
The person returns after nine days. Nothing is red. Days without records are shown as unknown, the habit list
offers the smallest version of each habit, and the next action is one small step.

## Creating an agent
Describe it, review the proposed configuration, choose what it may read, choose when it runs, review
permissions and estimated cost, test it, then activate it. An agent cannot be activated before a test run.
