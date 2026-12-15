# North America Outage Map

A live map of outages across Canada and the US: power, internet, phone, banking and severe weather. It runs on your own computer and uses free data only.

![Outage map screenshot](screenshot.png)

## Features

- Dark map with flashing pins, grouped into clusters by outage type
- Dashboard cards: click one to show only that type
- City lookup: everything within 50 km of a city, plus province- or state-wide alerts
- Banks & Telecoms tab: whether each bank and phone company is up or down
- Outage Assistant chat: ask "any outages near me?", "is Rogers down?", or report an outage
- User reports stay on the map for 6 hours
- Refreshes every 5 minutes

## Getting started

You need [Node.js](https://nodejs.org) 18 or newer—no packages to install.

bash
git clone https://github.com/YOUR-USERNAME/outage-map.git
cd outage-map
node server.js


To try it with sample pins, open http://localhost:3000/?demo=1

### Optional: Cloudflare Radar

For a second source of internet outages, create a free Cloudflare API token with **Account > Radar > Read** permission. Then create a file called `.env` in the project folder:

CLOUDFLARE_API_TOKEN=

The `.env` file is in `.gitignore`, so your token never gets uploaded.

## Data sources

| Type | Source |
|---|---|
| Power | Hydro-Québec, BC Hydro, and US utilities that use Kubra Storm Center (Pepco so far) |
| Internet | IODA (Georgia Tech), Cloudflare Radar |
| Phone and telecom | Status pages (Twilio, Zoom, Discord), plus website checks for Rogers, Bell, Telus, Verizon, AT&T and others |
| Banking | Status pages (Square, Wise, Plaid, Coinbase), plus website checks for RBC, TD, BMO, CIBC, Desjardins, Interac, Chase and others |
| Weather | US National Weather Service, Environment Canada |
| Map and city lookup | OpenStreetMap |

## Limits

- Most power companies don't publish free outage data, so power coverage has gaps.
- Banks and phone companies have no public outage feed. The app checks whether their websites respond, which can't prove their app, ATMs or network are working.
- The US Department of Energy's ODIN feed was offline when this was built, so it's switched off in `sources.js`.

## Adding a power company
you can add any power comapny add their APIs




## License

MIT
