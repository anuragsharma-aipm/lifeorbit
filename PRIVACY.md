# Privacy

This describes how the software behaves. Whoever runs a server for other people is responsible for that server, and needs their own privacy notice.

- **Where records are**: in the PostgreSQL database and data folder of the server you chose. The project has no central service and receives nothing. There is no telemetry, analytics, advertising or tracker.
- **What leaves the server**, and only after you turn it on:

| You turn on | What is sent | To whom |
|---|---|---|
| An AI provider | The information the agent or feature is allowed to read. It is listed for every request in the Privacy Centre | The provider you connected |
| Weather | A town name when you search, and then a rounded position | Open-Meteo |
| A news feed or calendar | A normal request for that address | The address you entered |
| Email | The agent's message, to your own address | The mail server the operator set |

- **Your journal** is not sent to an outside AI provider unless you allow it in the Privacy Centre *and* give that agent access.
- **Another provider** is used only if you chose it as your backup.
- **Training**: LifeOrbit never trains models on your records. An AI provider follows its own terms. Read them before you connect it.
- **Your control**: see, export, correct, restore and erase everything, choose how long records are kept, take back any agent's access, and delete the account together with its backups.
- **Cookies**: one to keep you signed in, one for your language and one for your colours. None of them follow you.
- **People who run the server** can reach its database and key. The administration page does not show anyone's records, but encryption cannot protect you from someone who controls the whole server. Use a server run by someone you trust.

LifeOrbit does not claim compliance with any law. See [the open legal questions](docs/legal-review.md).
