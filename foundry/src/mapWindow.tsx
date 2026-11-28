import { render } from "preact";
import type { MapInstance } from "../../src/instance.tsx";
import { EXPLORE_ZOOM_MAX, EXPLORE_ZOOM_MIN } from "../../src/jumpChart.ts";
import {  DARK_MAP, DEFAULT_HOME, DEFAULT_JUMP, HOME_SYSTEM, JUMP_RATING, MAP_WINDOW, MODULE_ID, SELECTED_HEX, ZOOM_MAX, ZOOM_MIN } from "./constants.ts";
import { Screen } from "./screen.tsx";
import "./types.ts";

interface MapBinding {
  view: MapInstance["View"];
  listen: MapInstance["on"];
}

interface MapApplication {
  readonly rendered: boolean;
  render(options?: { force?: boolean }): Promise<unknown>;
  close(options?: { animate?: boolean }): Promise<unknown>;
}

/** The one map instance. A second createMap would replace the shared sector cache. */
let binding: MapBinding | null = null;
/** The window content. A later Foundry render reuses it so the camera stays. */
let node: HTMLElement | null = null;
/** True while the map is mounted in the window. */
let painted = false;
/** The one window. Closing it leaves the instance, and the next open renders it again. */
let app: MapApplication | null = null;

/** Remember the map the window paints. Called once, when the module starts. */
export function installMapWindow(next: MapBinding): void {
  binding = next;
}

/** A Token-control button and an unbound keybinding that open or close the window. */
export function installMapControls(): void {
  game.keybindings.register(MODULE_ID, MAP_WINDOW, {
    name: "TRAVELLER_ASTROGATION.Keybindings.MapWindow.Name",
    hint: "TRAVELLER_ASTROGATION.Keybindings.MapWindow.Hint",
    editable: [],
    onDown: () => {
      toggleMapWindow();
      return true;
    },
  });
  Hooks.on("getSceneControlButtons", (...args: unknown[]) => {
    const controls = args[0] as { tokens?: { tools?: Record<string, object> } } | undefined;
    const tools = controls?.tokens?.tools;
    if (!tools) return;
    tools[MAP_WINDOW] = {
      name: MAP_WINDOW,
      order: 100,
      title: "TRAVELLER_ASTROGATION.Controls.MapWindow.Title",
      icon: "fa-solid fa-map",
      button: true,
      onChange: () => {
        toggleMapWindow();
      },
    };
  });
}

/** Apply a setting change to the open window. A closed window picks it up the next time it opens. */
export function refreshMapWindow(): void {
  if (node && painted) paint(node);
}

/** True while the map window is on screen. */
export function mapWindowOpen(): boolean {
  return app?.rendered === true;
}

/** Open the map window, or close it when it is already open. Returns whether it is opening. */
export function toggleMapWindow(): boolean {
  const Base = foundry.applications?.api?.ApplicationV2 as (new () => MapApplication) | undefined;
  if (!Base || !binding) {
    ui.notifications.warn("The map window is not available in this Foundry version.");
    return false;
  }
  if (!app) app = new (windowClass(Base))();
  if (app.rendered) {
    void app.close();
    return false;
  }
  void app.render({ force: true });
  return true;
}

/** Paint the free map into the window. The scene's saved camera is not read or written. */
function paint(target: HTMLElement): void {
  if (!binding) return;
  const zoom = zoomLimits();
  render(
    <Screen
      view={binding.view}
      listen={binding.listen}
      homeName={homeSystem()}
      jumpRating={jumpRating()}
      zoomMin={zoom.min}
      zoomMax={zoom.max}
      dark={darkMap()}
      selectedOutline={selectedHex()}
      tools={null}
      camera="free"
      sheetSide="right"
    />,
    target,
  );
  painted = true;
}

/** Drop the map. Sector release waits until no chart is still mounted. */
function unmount(): void {
  if (node && painted) render(null, node);
  painted = false;
  node = null;
}

/** A resizable window that renders the map into its body. */
function windowClass(Base: new () => MapApplication): new () => MapApplication {
  return class MapWindow extends Base {
    static DEFAULT_OPTIONS = {
      id: "traveller-astrogation-map",
      classes: ["traveller-astrogation-modal"],
      window: {
        title: "Koko's Traveller Astrogation",
        icon: "fa-solid fa-map",
        resizable: true,
      },
      position: {
        width: 1100,
        height: 720,
      },
    };

    async _renderHTML(): Promise<HTMLElement> {
      if (!node) {
        const created = document.createElement("div");
        created.className = "traveller-astrogation";
        created.addEventListener("wheel", (event) => event.stopPropagation());
        node = created;
      }
      return node;
    }

    _replaceHTML(result: HTMLElement, content: HTMLElement): void {
      if (result.parentElement !== content) content.replaceChildren(result);
      paint(result);
    }

    override async close(options?: { animate?: boolean }): Promise<this> {
      await super.close(options);
      unmount();
      return this;
    }
  };
}

/** The configured home system, or Regina when the setting is blank. */
function homeSystem(): string {
  const value = game.settings.get(MODULE_ID, HOME_SYSTEM);
  const text = typeof value === "string" ? value.trim() : "";
  return text || DEFAULT_HOME;
}

/** A setting that must be a positive number. Anything else uses the fallback. */
function positiveSetting(key: string, fallback: number): number {
  const value = game.settings.get(MODULE_ID, key);
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
}

/** True when the module draws the chart in dark ink. */
function darkMap(): boolean {
  return game.settings.get(MODULE_ID, DARK_MAP) === true;
}

/** True when the selected world's hex is outlined. */
function selectedHex(): boolean {
  return game.settings.get(MODULE_ID, SELECTED_HEX) === true;
}

/** The configured jump range, kept between 1 and 6. */
function jumpRating(): number {
  return Math.min(6, Math.max(1, Math.round(positiveSetting(JUMP_RATING, DEFAULT_JUMP))));
}

/** Explore-map zoom floor and ceiling. A reversed pair is swapped. */
function zoomLimits(): { min: number; max: number } {
  let min = positiveSetting(ZOOM_MIN, EXPLORE_ZOOM_MIN);
  let max = positiveSetting(ZOOM_MAX, EXPLORE_ZOOM_MAX);
  if (min > max) {
    const low = max;
    max = min;
    min = low;
  }
  return { min, max };
}
