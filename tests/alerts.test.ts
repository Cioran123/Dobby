import { describe, expect, it } from "vitest";
import { alertsFor } from "@/lib/office/alerts";

describe("footage alerts", () => {
  it("messages when the water station is empty and the sink is dirty", () => {
    const { messages } = alertsFor([{ zone: "water_station", status: "empty" }, { zone: "sink", status: "messy" }], {});
    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatch(/water station is empty/i);
    expect(messages[1]).toMatch(/sink area is dirty/i);
  });

  it("stays quiet when everything is ok or the zone is unknown", () => {
    expect(alertsFor([{ zone: "water_station", status: "ok" }, { zone: "plants", status: "empty" }], {}).messages).toEqual([]);
  });

  it("alerts once per problem, not every frame", () => {
    const first = alertsFor([{ zone: "water_station", status: "empty" }], {});
    expect(alertsFor([{ zone: "water_station", status: "empty" }], first.sent).messages).toEqual([]);
  });

  it("alerts again when the problem changes or comes back after ok", () => {
    const low = alertsFor([{ zone: "water_station", status: "low" }], {});
    const empty = alertsFor([{ zone: "water_station", status: "empty" }], low.sent);
    expect(empty.messages).toHaveLength(1);
    const fixed = alertsFor([{ zone: "water_station", status: "ok" }], empty.sent);
    expect(alertsFor([{ zone: "water_station", status: "empty" }], fixed.sent).messages).toHaveLength(1);
  });
});
