# Calendars, news, weather, email and CSV

All are optional, under **Settings, Integrations**. Each shows its real state.

- **Google Calendar**: in Google Calendar on a computer, open *Settings*, your calendar, *Secret address in iCal format*, copy it, and paste it as a calendar. Treat this address like a password.
- **Outlook**: *Settings, Calendar, Shared calendars, Publish a calendar*, and copy the ICS link.
- **Other calendars**: any `.ics` or `webcal://` address. Connected calendars are read-only and refresh about once an hour.
- **News**: any RSS or Atom address.
- **Weather**: search for your town. LifeOrbit asks [Open-Meteo](https://open-meteo.com/) with a rounded position and no name. Its free service is for non-commercial use. An operator can set `WEATHER_URL` in `.env` to another Open-Meteo server.
- **Email**: whoever runs the server sets the `SMTP_` lines in `.env`. Agents can then email you, and only you.
- **CSV**: under *Settings, Data management*, download a file to see its columns, and import your own with the same headings.

To Do, Google Tasks, Notion, Todoist, GitHub, Telegram, Fitbit, Garmin, Apple Health and Health Connect are **not built**. The page says so. You can log everything by hand under **Log activity**.
