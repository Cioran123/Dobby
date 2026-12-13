# Demo runbook

Setup on the demo laptop: `.env` filled in, then `OPEN_LIVE=1 npm run photon` and leave it running. Each job opens its live Notte browser on the laptop. Every payment and booking in the demo is simulated: the agent works on the real site, never pays there or contacts anyone, and OfficeKeep's own checkout page (marked "Simulated payment") takes over the same browser at the end.

## 1. Pantry restock → order placed

Text the agent **"restock the pantry"**.

1. A smol VM starts. The agent reads `footage/pantry-restock.mp4` and texts the shopping list.
2. On real walmart.com, it searches each item, adds it to the cart, sets quantities and keeps the total under `PANTRY_BUDGET_USD`.
3. Once the cart page passes the check, the browser switches to OfficeKeep checkout: "Paying $X with office card •••• 4242…" then "✓ Order placed".
4. Texts: the cart, "✅ Order placed: OK-…", then "Saved this workflow as a Notte Function".

## 2. Dirty kitchen → cleaning booked, saved for next time

Text **"check the kitchen"** (or anything with clean / dirty / mess / kitchen).

1. A VM starts. The agent reads `footage/cleaning.mp4` and texts what's wrong ("Sink area is dirty…").
2. On real thumbtack.com, it closes the filter questionnaire, picks the best-rated SF commercial cleaner, opens the pro's page and starts the request. It stops before contact details, so no business is contacted.
3. The browser switches to the OfficeKeep booking page with "✓ Booking confirmed".
4. Texts: the pick, "✅ Booking confirmed: OK-…", "Saved this workflow as a Notte Function… next time it runs as a script".

## 3. Proactive: event next week (scripted)

Run **`npm run proactive`** on the laptop. The phone gets: "Heads up: 'Client visit + team lunch' … next week, on Wednesday … book a kitchen deep clean and order catering? Reply yes."

Reply **"yes"**. Three texts follow a few seconds apart: cleaning booked with the cleaner from demo 2 ("ran the saved Notte Function"), catering ordered, and both on the calendar. This one is fully scripted (`lib/proactive.ts`): nothing runs and nothing is booked.

## Without the VM

`npm run pantry` and `npm run cleaning` run the same jobs on the laptop (faster to start). Add `PHOTON_MOCK=1 PRIMITIVE_MOCK=1` to rehearse without texting anyone.
