import { CREATE_SCENE, MODULE_ID, SCENE_BACKGROUND, SCENE_FLAG } from "./constants.ts";
import "./types.ts";

/** Data key Foundry places on the Configure Settings menu button. */
export const CREATE_SCENE_KEY = `${MODULE_ID}.${CREATE_SCENE}`;

/** True while a scene creation triggered from settings is in flight. */
let creating = false;

/** True for the scene this module created. */
export function isAstrogation(scene: FoundryScene | null): boolean {
  return scene?.getFlag(MODULE_ID, SCENE_FLAG) === true;
}

/** The Astrogation scene, if it has already been created. */
export function managedScene(): FoundryScene | null {
  const scenes = game.scenes?.contents ?? [];
  return scenes.find((scene) => isAstrogation(scene)) ?? null;
}

/** Create the Astrogation scene once and tell the GM it is in the navigation bar. */
export async function ensureScene(): Promise<FoundryScene> {
  const existing = managedScene();
  if (existing) {
    await backfillSceneImage(existing);
    syncCreateSceneButtons();
    return existing;
  }
  const created = await Scene.create({
    name: "Astrogation",
    navName: "Astrogation",
    navigation: true,
    width: 1600,
    height: 900,
    padding: 0,
    backgroundColor: "#10151b",
    background: { src: SCENE_BACKGROUND },
    thumb: SCENE_BACKGROUND,
    grid: { type: gridless(), size: 100 },
    tokenVision: false,
    ownership: { default: observer() },
    flags: { [MODULE_ID]: { [SCENE_FLAG]: true } },
  });
  const scene = Array.isArray(created) ? created[0] : created;

  if (!scene) throw new Error("Foundry did not return the Astrogation scene.");

  ui.notifications.info("Astrogation is in the scene navigation bar.");
  syncCreateSceneButtons();
  return scene;
}

/** Register the Configure Settings button that creates the Astrogation scene when absent. */
export function registerCreateSceneMenu(): void {
  const ApplicationV2 = foundry.applications?.api?.ApplicationV2;
  if (!ApplicationV2) return;
  const Menu = class extends ApplicationV2 {
    override async render(..._args: unknown[]): Promise<this> {
      if (!game.user?.isGM) {
        ui.notifications.warn("Only a GM can create the Astrogation scene.");
        return this;
      }
      if (creating || managedScene()) {
        syncCreateSceneButtons();
        return this;
      }
      creating = true;
      syncCreateSceneButtons();
      try {
        await ensureScene();
      } catch (reason: unknown) {
        const message = reason instanceof Error ? reason.message : "The Astrogation scene could not be created.";
        console.error(`${MODULE_ID} | ${message}`, reason);
        ui.notifications.error(message);
      } finally {
        creating = false;
        syncCreateSceneButtons();
      }
      return this;
    }
  };
  game.settings.registerMenu(MODULE_ID, CREATE_SCENE, {
    name: "TRAVELLER_ASTROGATION.Settings.CreateScene.Name",
    label: "TRAVELLER_ASTROGATION.Settings.CreateScene.Label",
    hint: "TRAVELLER_ASTROGATION.Settings.CreateScene.Hint",
    icon: "fa-solid fa-map",
    type: Menu,
    restricted: true,
  });
  Hooks.on("renderSettingsConfig", (_app, html) => {
    syncCreateSceneButtons(elementFrom(html));
  });
  Hooks.on("createScene", () => syncCreateSceneButtons());
  Hooks.on("deleteScene", () => syncCreateSceneButtons());
  Hooks.on("updateScene", () => syncCreateSceneButtons());
}

/** Disable the Configure Settings button whenever the Astrogation scene already exists. */
export function syncCreateSceneButtons(root?: ParentNode | null): void {
  const scope = root ?? (typeof document !== "undefined" ? document : null);
  if (!scope) return;
  const disabled = creating || Boolean(managedScene());
  for (const node of scope.querySelectorAll(`button[data-key="${CREATE_SCENE_KEY}"]`)) {
    if ("disabled" in node) (node as HTMLButtonElement).disabled = disabled;
  }
}

/** Fill in the default map image on an older managed scene that has neither background nor thumbnail. */
async function backfillSceneImage(scene: FoundryScene): Promise<void> {
  if (scene.thumb || sceneBackgroundSrc(scene)) return;
  if (scene.initialLevel?.update) {
    await scene.initialLevel.update({ "background.src": SCENE_BACKGROUND });
    await scene.update?.({ thumb: SCENE_BACKGROUND });
    return;
  }
  await scene.update?.({
    background: { src: SCENE_BACKGROUND },
    thumb: SCENE_BACKGROUND,
  });
}

function sceneBackgroundSrc(scene: FoundryScene): string {
  const src = scene.initialLevel?.background?.src ?? scene.background?.src ?? "";
  return typeof src === "string" ? src.trim() : "";
}

function elementFrom(html: unknown): ParentNode | null {
  if (!html || typeof html !== "object") return null;
  if ("querySelectorAll" in html && typeof (html as ParentNode).querySelectorAll === "function") {
    return html as ParentNode;
  }
  const first = (html as { [index: number]: unknown })[0];
  if (first && typeof first === "object" && "querySelectorAll" in first) {
    return first as ParentNode;
  }
  return null;
}

/** Foundry's gridless grid type, or 0 when that constant is missing. */
function gridless(): number {
  const types = (globalThis as { CONST?: { GRID_TYPES?: { GRIDLESS?: number } } }).CONST?.GRID_TYPES;
  return typeof types?.GRIDLESS === "number" ? types.GRIDLESS : 0;
}

/** Foundry's observer ownership level, or 2 when that constant is missing. */
function observer(): number {
  const levels = (globalThis as { CONST?: { DOCUMENT_OWNERSHIP_LEVELS?: { OBSERVER?: number } } }).CONST
    ?.DOCUMENT_OWNERSHIP_LEVELS;
  return typeof levels?.OBSERVER === "number" ? levels.OBSERVER : 2;
}
