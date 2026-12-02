import { assertEquals } from "@std/assert";
import { CREATE_SCENE, MODULE_ID, SCENE_BACKGROUND, SCENE_FLAG } from "./constants.ts";
import { CREATE_SCENE_KEY, ensureScene, registerCreateSceneMenu, syncCreateSceneButtons } from "./scene.ts";

interface FakeButton {
  disabled: boolean;
}

interface FakeScope {
  querySelectorAll(selector: string): FakeButton[];
}

function makeScene(overrides: {
  id?: string;
  managed?: boolean;
  thumb?: string | null;
  backgroundSrc?: string | null;
  v14?: boolean;
} = {}): {
  scene: FoundryScene;
  sceneUpdates: Array<Record<string, unknown>>;
  levelUpdates: Array<Record<string, unknown>>;
} {
  const sceneUpdates: Array<Record<string, unknown>> = [];
  const levelUpdates: Array<Record<string, unknown>> = [];
  const managed = overrides.managed ?? true;
  const scene: FoundryScene = {
    id: overrides.id ?? "scene-1",
    name: "Astrogation",
    thumb: overrides.thumb ?? null,
    background: { src: overrides.backgroundSrc ?? null },
    initialLevel: overrides.v14
      ? {
        background: { src: overrides.backgroundSrc ?? null },
        update: (data) => {
          levelUpdates.push(data);
          return Promise.resolve();
        },
      }
      : undefined,
    getFlag(scope, key) {
      return scope === MODULE_ID && key === SCENE_FLAG ? managed : undefined;
    },
    update(data) {
      sceneUpdates.push(data);
      return Promise.resolve();
    },
  };
  return { scene, sceneUpdates, levelUpdates };
}

function fakeScope(button: FakeButton): ParentNode {
  const scope: FakeScope = {
    querySelectorAll(selector: string) {
      return selector === `button[data-key="${CREATE_SCENE_KEY}"]` ? [button] : [];
    },
  };
  return scope as unknown as ParentNode;
}

function withFoundryGlobals(run: (env: {
  scenes: FoundryScene[];
  createdPayloads: Array<Record<string, unknown>>;
  menus: Array<{ module: string; key: string; config: FoundrySettingMenu }>;
  hooks: Map<string, Array<(...args: unknown[]) => unknown>>;
  notices: string[];
  button: FakeButton;
}) => Promise<void> | void): Promise<void> {
  const g = globalThis as Record<string, unknown>;
  const saved = {
    game: g.game,
    Scene: g.Scene,
    ui: g.ui,
    Hooks: g.Hooks,
    foundry: g.foundry,
    document: g.document,
    CONST: g.CONST,
  };
  const scenes: FoundryScene[] = [];
  const createdPayloads: Array<Record<string, unknown>> = [];
  const menus: Array<{ module: string; key: string; config: FoundrySettingMenu }> = [];
  const hooks = new Map<string, Array<(...args: unknown[]) => unknown>>();
  const notices: string[] = [];
  const button: FakeButton = { disabled: false };

  class FakeAppV2 {
    render(..._args: unknown[]): Promise<this> {
      return Promise.resolve(this);
    }
  }

  g.game = {
    user: { isGM: true },
    scenes: { contents: scenes },
    settings: {
      registerMenu(module: string, key: string, config: FoundrySettingMenu) {
        menus.push({ module, key, config });
      },
    },
  };
  g.Scene = {
    create(data: Record<string, unknown>) {
      createdPayloads.push(data);
      const { scene } = makeScene({
        id: `created-${createdPayloads.length}`,
        managed: true,
        thumb: typeof data.thumb === "string" ? data.thumb : null,
        backgroundSrc: (data.background as { src?: string } | undefined)?.src ?? null,
      });
      scenes.push(scene);
      return Promise.resolve(scene);
    },
  };
  g.ui = {
    notifications: {
      info(msg: string) {
        notices.push(`info:${msg}`);
      },
      warn(msg: string) {
        notices.push(`warn:${msg}`);
      },
      error(msg: string) {
        notices.push(`error:${msg}`);
      },
    },
  };
  g.Hooks = {
    on(name: string, fn: (...args: unknown[]) => unknown) {
      const list = hooks.get(name) ?? [];
      list.push(fn);
      hooks.set(name, list);
      return list.length;
    },
  };
  g.foundry = { applications: { api: { ApplicationV2: FakeAppV2 } } };
  g.document = fakeScope(button);
  g.CONST = {
    GRID_TYPES: { GRIDLESS: 0 },
    DOCUMENT_OWNERSHIP_LEVELS: { OBSERVER: 2 },
  };

  return Promise.resolve()
    .then(() => run({ scenes, createdPayloads, menus, hooks, notices, button }))
    .finally(() => {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete g[key];
        else g[key] = value;
      }
    });
}

Deno.test("Astrogation scene management and settings button", async (test) => {
  await test.step("creates the scene with the repository map image as background and thumbnail", async () => {
    await withFoundryGlobals(async ({ scenes, createdPayloads, button }) => {
      syncCreateSceneButtons();
      assertEquals(button.disabled, false);

      await ensureScene();

      assertEquals(createdPayloads.length, 1);
      assertEquals(createdPayloads[0].background, { src: SCENE_BACKGROUND });
      assertEquals(createdPayloads[0].thumb, SCENE_BACKGROUND);
      assertEquals(scenes.length, 1);
      assertEquals(button.disabled, true);
    });
  });

  await test.step("backfills the image on an existing managed scene that has none, without touching custom images", async () => {
    await withFoundryGlobals(async ({ scenes, createdPayloads }) => {
      const bare = makeScene({ id: "old-v14", v14: true });
      scenes.push(bare.scene);
      await ensureScene();
      assertEquals(createdPayloads.length, 0);
      assertEquals(bare.levelUpdates, [{ "background.src": SCENE_BACKGROUND }]);
      assertEquals(bare.sceneUpdates, [{ thumb: SCENE_BACKGROUND }]);

      scenes.length = 0;
      const custom = makeScene({ id: "custom", backgroundSrc: "worlds/test/custom.webp", thumb: "worlds/test/custom.webp" });
      scenes.push(custom.scene);
      await ensureScene();
      assertEquals(custom.sceneUpdates.length, 0);
      assertEquals(custom.levelUpdates.length, 0);
    });
  });

  await test.step("registers a GM menu button that stays disabled while the scene exists and creates it when absent", async () => {
    await withFoundryGlobals(async ({ scenes, createdPayloads, menus, hooks, button }) => {
      registerCreateSceneMenu();
      assertEquals(menus.length, 1);
      assertEquals(menus[0].module, MODULE_ID);
      assertEquals(menus[0].key, CREATE_SCENE);
      assertEquals(menus[0].config.restricted, true);

      const renderHooks = hooks.get("renderSettingsConfig") ?? [];
      const deleteHooks = hooks.get("deleteScene") ?? [];

      // Absent -> enabled
      for (const fn of renderHooks) fn({}, fakeScope(button));
      assertEquals(button.disabled, false);

      // Trigger menu -> creates scene and disables button
      const MenuClass = menus[0].config.type;
      await new MenuClass().render();
      assertEquals(createdPayloads.length, 1);
      assertEquals(button.disabled, true);

      // Re-rendering while scene exists keeps it disabled
      button.disabled = false;
      for (const fn of renderHooks) fn({}, fakeScope(button));
      assertEquals(button.disabled, true);

      // Deleting the scene re-enables the button
      scenes.length = 0;
      for (const fn of deleteHooks) fn();
      assertEquals(button.disabled, false);
    });
  });
});
