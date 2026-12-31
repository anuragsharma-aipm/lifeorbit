# Add or correct a language

You do not need to write code to correct a text: edit `frontend/messages/hi-IN.json` on GitHub.

For a new language, for example Bengali (`bn-IN`):

1. Copy `frontend/messages/en-GB.json` to `bn-IN.json`, and `backend/app/locales/en-GB.json` to `bn-IN.json`. Translate the values, never the keys.
2. Keep what is inside `{ }`. In `{n, plural, one {# day} other {# days}}`, use the [plural forms of your language](https://www.unicode.org/cldr/charts/latest/supplemental/language_plural_rules.html).
3. Add the language to `LOCALES` in `frontend/lib/i18n.ts`. The server finds its own file. Arabic, Hebrew, Persian and Urdu are already set to be written from right to left.
4. Translate the texts in `backend/app/agent_templates/*.json`, and the distress words in `backend/app/core/safety.py`. Ask a native speaker about the last one.
5. Run `npm run check:i18n` and the backend tests. They name every missing text.

**Tone:** warm, plain, respectful. In Hindi we use आप, everyday words, and gender-neutral sentences where possible. Do not translate word by word: say what a kind person would say.
