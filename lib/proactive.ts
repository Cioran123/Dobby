// Proactive demo: OfficeKeep notices an event on the calendar and offers to prep the office.
// ponytail: the event and the follow-up bookings are scripted for the demo (nothing is booked). A real version reads
// the office calendar and runs the saved book-cleaning Function plus a catering chore.
import { read, update } from "./store";
import { notify } from "./adapters/notify";
import { CARD } from "./agent/checkout";

const day = (d: Date) => d.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });

/** The offer text and the replies to a "yes", for an event on Wednesday of next week (weeks start Monday). */
export function eventPrep(today: Date, cleaner?: { name: string; price: number }) {
  const wed = new Date(today);
  wed.setDate(today.getDate() - ((today.getDay() + 6) % 7) + 9);
  const tue = new Date(wed);
  tue.setDate(wed.getDate() - 1);
  const who = cleaner ? `${cleaner.name}, the cleaner I booked last time,` : "the cleaner I booked last time";
  return {
    eventDate: wed.toLocaleDateString("en-CA"), // YYYY-MM-DD, local
    offer: `📅 Heads up: "Client visit + team lunch" (about 40 people) is next week, on ${day(wed)}. Want me to book a kitchen deep clean the evening before and order catering for lunch? Reply yes and I'll handle both.`,
    yes: `On it. Booking both before ${day(wed)}.`,
    followUps: [
      `🧽 Cleaning booked: ${who} on ${day(tue)} at 6 PM. I ran the workflow I saved as a Notte Function, so no agent run was needed.${cleaner ? ` $${cleaner.price.toFixed(2)}.` : ""}`,
      `🥗 Catering ordered: boxed lunches for 40 (sandwiches, salads, cookies, drinks), delivered ${day(wed)} at 11:30 AM. $760.00.`,
      `📅 Both are on the office calendar and paid with ${CARD}, within the event budget (simulated payments for the demo). I'll check the kitchen footage again that morning.`,
    ],
  };
}

/** Last cleaner the agent lined up (from a booking receipt), so the scripted follow-up names a real result. */
export function lastCleaner() {
  const r = read().runs.findLast((r) => r.choreId === "book-cleaning" && r.status === "succeeded" && r.receipt)?.receipt;
  return r && { name: r.merchant.replace(/ \(via .*\)$/, ""), price: r.total };
}

export async function sendEventPrepOffer(today = new Date()) {
  const p = eventPrep(today, lastCleaner());
  update((db) => void (db.offer = { kind: "event-prep", eventDate: p.eventDate }));
  await notify(p.offer);
}

/** Answer to yes/no while an offer is open. The follow-ups go out over the next few seconds. */
export function answerOffer(approve: boolean, gapMs = 3000): string {
  update((db) => void delete db.offer);
  if (!approve) return "OK, I won't book anything for it.";
  const p = eventPrep(new Date(), lastCleaner());
  void (async () => {
    for (const m of p.followUps) {
      await new Promise((r) => setTimeout(r, gapMs));
      await notify(m);
    }
  })();
  return p.yes;
}
