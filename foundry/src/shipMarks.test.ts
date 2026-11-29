/// <reference lib="deno.ns" />
import { assertEquals } from "@std/assert";
import {
  findManagedShips,
  isManagedShip,
  shipById,
  shipsAtSystems,
} from "./shipMarks.ts";

const MODULE = "traveller-blueprint";
const hull = { id: "d-1", name: "Beowulf" };

function ship(fields: {
  id: string;
  name: string;
  type?: string;
  pack?: string | null;
  managed?: boolean;
  designs?: unknown[];
  currentSystem?: { name: string; sector: string; hex: string };
}): FoundryActor {
  const flags: Record<string, Record<string, unknown>> = {};
  const record: Record<string, unknown> = {};
  if (fields.managed === true) record.managed = true;
  if (fields.designs) record.designs = fields.designs;
  if (fields.currentSystem) record.currentSystem = fields.currentSystem;
  if (Object.keys(record).length > 0) flags[MODULE] = record;
  return {
    id: fields.id,
    name: fields.name,
    type: fields.type ?? "spacecraft",
    pack: fields.pack ?? null,
    flags,
  };
}

function withActors<T>(actors: FoundryActor[], run: () => T): T {
  const host = globalThis as typeof globalThis & { game: typeof game };
  const previous = host.game;
  host.game = {
    modules: { get: (id: string) => id === MODULE ? { active: true } : undefined },
    actors: { contents: actors },
  } as typeof game;
  try {
    return run();
  } finally {
    host.game = previous;
  }
}

Deno.test("managed Shipyard ships", async (test) => {
  await test.step("treats flagged spacecraft as managed", () => {
    assertEquals(isManagedShip({ type: "spacecraft", flags: { [MODULE]: { managed: true } } }), true);
    assertEquals(isManagedShip({ type: "spacecraft", flags: { [MODULE]: { designs: [hull] } } }), true);
    assertEquals(isManagedShip({ type: "spacecraft" }), false);
    assertEquals(isManagedShip({ type: "spacecraft", flags: { [MODULE]: { designs: [] } } }), false);
    assertEquals(isManagedShip({ type: "traveller-blueprint.ship", flags: { [MODULE]: { managed: true } } }), false);
    assertEquals(isManagedShip({ type: "robot" }), false);
    assertEquals(isManagedShip(null), false);
  });

  await test.step("lists world Shipyard ships and skips unmanaged spacecraft", () => {
    const managed = ship({
      id: "a1",
      name: "Beowulf",
      managed: true,
      currentSystem: { name: "Regina", sector: "Spinward Marches", hex: "1910" },
    });
    const fromDesigns = ship({
      id: "a2",
      name: "Scout",
      designs: [hull],
      currentSystem: { name: "Efate", sector: "Spinward Marches", hex: "1705" },
    });
    const unofficial = ship({
      id: "old",
      name: "Legacy",
      type: "traveller-blueprint.ship",
      managed: true,
      currentSystem: { name: "Regina", sector: "Spinward Marches", hex: "1910" },
    });
    const stock = ship({
      id: "stock",
      name: "Stock",
      currentSystem: { name: "Regina", sector: "Spinward Marches", hex: "1910" },
    });
    const packed = ship({
      id: "pack",
      name: "Packed Beowulf",
      managed: true,
      pack: "worlds",
      currentSystem: { name: "Regina", sector: "Spinward Marches", hex: "1910" },
    });
    withActors([managed, fromDesigns, unofficial, stock, packed], () => {
      assertEquals(shipsAtSystems().map((row) => row.id), ["a1", "a2"]);
      assertEquals(findManagedShips("Beowulf").map((row) => row.id), ["a1"]);
      assertEquals(findManagedShips("legacy"), []);
      assertEquals(shipById("a1")?.id, "a1");
      assertEquals(shipById("old"), null);
      assertEquals(shipById("stock"), null);
    });
  });
});
