# Threat model

**What we protect:** journals and reflections, health and money notes, AI keys, sign-in, and the freedom not to be judged by software.

| Who or what | How | What LifeOrbit does | What remains |
|---|---|---|---|
| Stranger on the internet | Guesses passwords | Argon2id, limits per account and address, two-step sign-in | Weak passwords without two-step |
| Stranger on the internet | Reaches a new server first and becomes its administrator | `SETUP_CODE`. The port is local-only by default | Servers opened without the code |
| Another account | Tries ids of your records | Every query is limited to the owner, with tests | A future query that forgets. Reviewers check for it |
| Another website | Sends requests in your name | A required header, SameSite cookie, no cross-site access, no framing | |
| A person with an account | Makes the server call private systems | Addresses are checked and pinned on every connection and redirect | The Personal Edition allows AI on your own network |
| Text in a news feed or invitation | Gives an agent hidden instructions | Marked as outside text. Agents have no tools. Links are removed | A misleading paragraph |
| An AI provider | Keeps or uses what it receives | Off by default, per-agent permission, journal gate, local-only mode, a record of every request | The provider's own terms |
| Someone with a stolen database copy | Reads it | Sensitive columns are encrypted and the key is stored separately. Passwords use Argon2id, and so do two-step recovery codes, so neither can be searched offline | Goal titles, tasks, events and amounts are readable. Encrypt the disk |
| Someone with the whole server | Reads all of it | Nothing can prevent this | Use a server you trust |
| A harmful package | Runs in the build | Locked versions, few dependencies, no root in containers | Review updates |
| Loss of `SECRET_KEY` | Encrypted records cannot be read | Readable export, and guides that say to keep a copy | Losing both |

Not covered: malware on your own device, and pressure from people around you. If someone may look at your screen, sign out, and see *Settings, Sign-in and security* for other devices.
