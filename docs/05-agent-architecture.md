# Agent architecture

An agent is a saved description: a job, permissions, a schedule and a style. It is not a program, and it has no tools.

```mermaid
sequenceDiagram
  participant S as Schedule or you
  participant W as Worker
  participant G as AI gateway
  participant P as Provider
  S->>W: a run is due (saved once for each agent and time)
  W->>W: read only the allowed kinds of information
  alt a provider is chosen
    W->>G: instructions + information, with outside text marked
    G->>G: local-only? journal allowed? within limits?
    G->>P: request
    P-->>G: text
    G->>G: record provider, kinds sent, tokens and cost
  else no AI
    W->>W: write a briefing by fixed rules
  end
  W->>W: remove links and pictures, attach sources from the feeds
  W-->>S: result, with suggested tasks waiting for a decision
```

- **Permissions** are named in `READERS` in `modules/agent_runner.py`. A reader is the only path from records to an agent. Taking access away applies to the next run. An agent with new permissions must be tested again.
- **Outside text** (news, calendar) is wrapped in `<untrusted_content>`. The rules tell the model to treat it as information. Since an agent can only write text and suggest tasks, a successful trick can at most produce a bad paragraph.
- **Which provider**: the agent's own, or the one for that purpose, or the default. The backup provider is used only if you chose one.
- **Sources** are the feed items the server gave to the agent. A model cannot add a source.
- **Memory** is off by default. Notes are short, encrypted, and can be changed or deleted by you.
- **Failure**: three attempts for temporary errors, and then a plain explanation. A missed daily run that is more than 12 hours late is skipped, and not piled up.
- **Templates** are JSON files in `backend/app/agent_templates` (`lifeorbit.agent/v1`). Exported agents have the same format, without keys, background notes, memories or history.

The ten templates: Orbit (chief of staff), Optimus (AI news), Energy (industry news), Ascend (career), Vital (wellness), Momentum (discipline), Harmony (family), Wisdom (learning), Compass (reflection) and Prosper (money).
