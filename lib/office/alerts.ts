// Footage alerts: per-zone statuses from a video frame → messages for the office manager.
// Judges the office's condition only, never people.
export type Status = "ok" | "low" | "empty" | "messy" | "spill";
export type ZoneStatus = { zone: string; status: Status; note?: string };

const rules: Record<string, Partial<Record<Status, string>>> = {
  water_station: {
    low: "Water station is running low. Time to order more water.",
    empty: "Water station is empty. Time to order more water.",
  },
  sink: {
    messy: "Sink area is dirty: dishes or food left out. It needs cleaning.",
    spill: "There's a spill at the sink. It needs cleaning.",
  },
  floor_counter: {
    messy: "Kitchen counter is messy. It needs cleaning.",
    spill: "There's a spill on the counter or floor. It needs cleaning.",
  },
};

/**
 * Which statuses deserve a message, given what was already alerted (`sent`: zone → status).
 * A zone alerts once per problem, and again only after it has been seen `ok` in between.
 * Returns the messages and the new `sent` map to store.
 */
export function alertsFor(statuses: ZoneStatus[], sent: Record<string, Status>) {
  const next = { ...sent };
  const messages: string[] = [];
  for (const { zone, status, note } of statuses) {
    if (status === "ok") {
      delete next[zone];
      continue;
    }
    const text = rules[zone]?.[status];
    if (!text || next[zone] === status) continue;
    next[zone] = status;
    messages.push(note ? `${text} (${note})` : text);
  }
  return { messages, sent: next };
}
