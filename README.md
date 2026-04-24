# DeskBook — Co-Working Desk Booking App

A lightweight, static web app for booking desks at a co-working space. No backend or database required — runs entirely in the browser using `localStorage`.

## Features

- **Book a desk** — name, date (Mon–Fri only), time slot, desk preference
- **Time slots** — Morning (9 AM–12 PM), Afternoon (1 PM–5 PM), Full Day
- **Recurring bookings** — repeat weekly for 2–12 weeks from the selected date
- **Cancellations** — cancel any upcoming booking from the My Bookings tab
- **No double booking** — same person can't book the same slot twice on the same day
- **No overbooking** — capped at 10 desks per time slot per day
- **Live availability** — colour-coded desk availability shown before confirming
- **Filters** — search by name, filter by slot or upcoming/past

## Hosting on GitHub Pages

1. Push this folder to a GitHub repository
2. Go to **Settings → Pages**
3. Set source to **Deploy from a branch → `main` → `/ (root)`**
4. Your app will be live at `https://<your-username>.github.io/<repo-name>/`

## Local development

Just open `index.html` in any browser — no build step needed.
