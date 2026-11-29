import { loadSurveyedWorld } from "../../src/mapRoute.ts";
import type { ChartShip } from "../../src/ui/shipMark.ts";
import { shipsShown } from "./astro.ts";
import "./types.ts";

/** Koko's Traveller Ship Design. The previous one-L id is not this module. */
const SHIP_MODULE = "traveller-blueprint";
/** Official Mongoose spacecraft type. Shipyard ships are this type with module flags. */
const SPACECRAFT_TYPE = "spacecraft";

/** True when the ship design module is enabled in this world. */
export function shipDesignActive(): boolean {
  return game.modules?.get(SHIP_MODULE)?.active === true;
}

/**
 * True when the Shipyard created this spacecraft.
 * Hand-built official spacecraft stay unmanaged.
 */
export function isManagedShip(actor: { type?: string; flags?: Record<string, Record<string, unknown> | undefined> } | null | undefined): boolean {
  if (!actor || actor.type !== SPACECRAFT_TYPE) return false;
  const flags = actor.flags?.[SHIP_MODULE] ?? {};
  if (flags.managed === true) return true;
  return Array.isArray(flags.designs) && flags.designs.length > 0;
}

/** A Shipyard ship whose current system is known. */
export interface SystemShip {
  id: string;
  name: string;
  sector: string;
  hex: string;
}

/** A ship offered in chat when multiple ships share a name. */
export interface ShipChoice {
  id: string;
  name: string;
  system: string;
}

/** One stop stored in a ship's jumpRoute or targetSystem flag. */
export interface RoutePlace {
  name: string;
  sector: string;
  hex: string;
  worldX: number | null;
  worldY: number | null;
}

/** Match world Shipyard ships by name. Exact matches win over partial matches. */
export function findManagedShips(name: string): FoundryActor[] {
  if (!shipDesignActive()) return [];
  const query = name.trim().toLowerCase();
  if (!query) return [];
  const ships = worldShips();
  const exact = ships.filter((actor) => actor.name.trim().toLowerCase() === query);
  const matched = exact.length > 0
    ? exact
    : ships.filter((actor) => actor.name.trim().toLowerCase().includes(query));
  return matched.sort((left, right) =>
    left.name.localeCompare(right.name)
    || formatShipSystem(left).localeCompare(formatShipSystem(right))
    || left.id.localeCompare(right.id)
  );
}

/** Look up a single world Shipyard ship by actor id. */
export function shipById(id: string): FoundryActor | null {
  if (!shipDesignActive()) return null;
  return worldShips().find((actor) => actor.id === id) ?? null;
}

/** Label for a chat ship-selection button: name and current system. */
export function describeShipChoice(actor: FoundryActor): ShipChoice {
  return {
    id: actor.id,
    name: actor.name.trim() || "Ship",
    system: formatShipSystem(actor),
  };
}

/** The ship's effective jump rating, or 0 when it has no jump drive. */
export function shipJumpRating(actor: FoundryActor): number {
  const value = Number(actor.system?.spacecraft?.jdrive);
  if (!Number.isFinite(value) || value < 1) return 0;
  return Math.min(6, Math.floor(value));
}

/** The ship's current system flag, including display name and coordinates when present. */
export function shipOriginPlace(actor: FoundryActor): RoutePlace | null {
  return readPlace(actor);
}

/** Store a plotted jump route on the ship and set its next jump destination. */
export async function storeShipRoute(actor: FoundryActor, stops: readonly RoutePlace[]): Promise<void> {
  if (!actor.update || stops.length < 2) return;
  const serialized = stops.map((stop) => ({
    name: stop.name,
    sector: stop.sector,
    hex: stop.hex,
    worldX: stop.worldX,
    worldY: stop.worldY,
  }));
  const patch: Record<string, unknown> = {
    [`flags.${SHIP_MODULE}.jumpRoute`]: serialized,
    [`flags.${SHIP_MODULE}.targetSystem`]: serialized[1],
    ...deleteFlagPatch(`flags.${SHIP_MODULE}`, "jumpPrepped"),
  };
  await actor.update(patch, { travelerBlueprintSync: true });
}

/** Shipyard ships with a current system. Attached breakaway hulls stay off the list. */
export function shipsAtSystems(): SystemShip[] {
  if (!shipDesignActive()) return [];
  const ships = worldShips();
  const attached = attachedBreakawayIds(ships);
  const listed: SystemShip[] = [];
  for (const actor of ships) {
    if (attached.has(actor.id)) continue;
    const place = readPlace(actor);
    if (!place) continue;
    listed.push({
      id: actor.id,
      name: actor.name.trim() || "Ship",
      sector: place.sector,
      hex: place.hex,
    });
  }
  listed.sort((left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id));
  return listed;
}

/** Open the ship actor sheet. A missing actor or sheet does nothing. */
export function openShipActor(id: string): void {
  const actor = worldShips().find((item) => item.id === id);
  const render = actor?.sheet?.render;
  if (render) void render.call(actor.sheet, true);
}

/** Shipyard ships on the chart. Hidden, and empty, unless ship design is active. */
export async function resolveShipMarks(): Promise<ChartShip[]> {
  if (!shipDesignActive() || !shipsShown()) return [];
  const ships = worldShips();
  const carried = carriedIds(ships);
  const groups = new Map<string, ChartShip>();
  for (const actor of ships) {
    if (carried.has(actor.id)) continue;
    const place = readPlace(actor);
    if (!place) continue;
    const key = `${place.sector}|${place.hex}`;
    const existing = groups.get(key);
    if (existing) {
      existing.count += 1;
      if (existing.worldX === null && place.worldX !== null && place.worldY !== null) {
        existing.worldX = place.worldX;
        existing.worldY = place.worldY;
      }
      continue;
    }
    groups.set(key, { ...place, count: 1 });
  }
  const marks = [...groups.values()];
  await Promise.all(marks.map((mark) => fillCoordinates(mark)));
  return marks;
}

/** Redraw ship marks when a Shipyard ship is created, moved, or deleted. */
export function watchShipActors(onChange: () => void): () => void {
  const created = Hooks.on("createActor", onChange);
  const updated = Hooks.on("updateActor", onChange);
  const deleted = Hooks.on("deleteActor", onChange);
  return () => {
    Hooks.off("createActor", created);
    Hooks.off("updateActor", updated);
    Hooks.off("deleteActor", deleted);
  };
}

/** World Shipyard ships. Compendium copies and unmanaged spacecraft are not on the map. */
function worldShips(): FoundryActor[] {
  const actors = game.actors?.contents ?? [];
  return actors.filter((actor) => isManagedShip(actor) && !actor.pack);
}

/** Breakaway hulls joined to a parent. A detached hull stays in the system list. */
function attachedBreakawayIds(ships: readonly FoundryActor[]): Set<string> {
  const ids = new Set<string>();
  for (const ship of ships) {
    const bay = ship.system?.breakawayBay;
    if (!bay) continue;
    for (const [id, entry] of Object.entries(bay)) {
      if (!id || !breakawayAttached(entry)) continue;
      ids.add(id);
    }
  }
  return ids;
}

/** A bay entry is joined unless it was explicitly detached. */
function breakawayAttached(entry: unknown): boolean {
  if (entry == null || entry === false || entry === 0) return false;
  if (typeof entry !== "object") return true;
  return (entry as { attached?: unknown }).attached !== false;
}

/** Actor ids stored in another ship's module bay or breakaway bay. */
function carriedIds(ships: readonly FoundryActor[]): Set<string> {
  const ids = new Set<string>();
  for (const ship of ships) {
    for (const bay of [ship.system?.moduleBay, ship.system?.breakawayBay]) {
      if (!bay) continue;
      for (const [id, value] of Object.entries(bay)) {
        if (!id || value == null || value === false || value === 0) continue;
        ids.add(id);
      }
    }
  }
  return ids;
}

function readPlace(actor: FoundryActor): RoutePlace | null {
  const raw = actor.getFlag?.(SHIP_MODULE, "currentSystem") ?? actor.flags?.[SHIP_MODULE]?.currentSystem;
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const sector = String(value.sector ?? "").trim();
  const hex = String(value.hex ?? "").trim();
  if (!sector || !hex) return null;
  const worldX = Number(value.worldX);
  const worldY = Number(value.worldY);
  return {
    name: String(value.name ?? "").trim(),
    sector,
    hex,
    worldX: Number.isFinite(worldX) ? worldX : null,
    worldY: Number.isFinite(worldY) ? worldY : null,
  };
}

function formatShipSystem(actor: FoundryActor): string {
  const place = readPlace(actor);
  if (!place) return "No system set";
  return place.name ? `${place.name} (${place.sector} ${place.hex})` : `${place.sector} ${place.hex}`;
}

function deleteFlagPatch(parentPath: string, key: string): Record<string, unknown> {
  const ForcedDeletion = (globalThis as { foundry?: { data?: { operators?: { ForcedDeletion?: new () => unknown } } } })
    .foundry?.data?.operators?.ForcedDeletion;
  if (typeof ForcedDeletion === "function") {
    return { [`${parentPath}.${key}`]: new ForcedDeletion() };
  }
  return { [`${parentPath}.-=${key}`]: null };
}

async function fillCoordinates(mark: ChartShip): Promise<void> {
  if (mark.worldX !== null && mark.worldY !== null) return;
  try {
    const world = await loadSurveyedWorld(mark.sector, mark.hex);
    if (world.worldX !== null && world.worldY !== null) {
      mark.worldX = world.worldX;
      mark.worldY = world.worldY;
    }
  } catch {
    // No catalog hit. A world already on the chart can still place this hex.
  }
}
