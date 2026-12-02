/// <reference lib="deno.ns" />
import { assertEquals } from "@std/assert";
import { placeTravellerMapTool } from "./sceneControls.ts";

interface Tool {
  name: string;
  title?: string;
  icon?: string;
  order?: number;
  visible?: boolean;
  button?: boolean;
  onChange?: () => void;
}

interface Group {
  name?: string;
  title?: string;
  icon?: string;
  order?: number;
  visible?: boolean;
  tools?: Tool[] | Record<string, Tool>;
}

Deno.test("traveller scene control", async (test) => {
  await test.step("creates the group last in the fields of an object control list", () => {
    let opened = 0;
    const controls: Record<string, Group> = {
      tokens: { name: "tokens", order: 1, tools: {} },
    };
    placeTravellerMapTool(controls, () => {
      opened += 1;
    });
    const group = controls.traveller;
    assertEquals(group?.name, "traveller");
    assertEquals(group?.title, "Traveller");
    assertEquals(group?.icon, "fa-solid fa-shuttle-space");
    assertEquals(group?.order, 1000);
    assertEquals(group?.visible, true);
    const tool = toolRecord(group).map;
    assertEquals(tool?.name, "map");
    assertEquals(tool?.title, "TRAVELLER_ASTROGATION.Controls.MapWindow.Title");
    assertEquals(tool?.icon, "fa-solid fa-map");
    assertEquals(tool?.order, 30);
    assertEquals(tool?.visible, true);
    assertEquals(tool?.button, true);
    tool?.onChange?.();
    assertEquals(opened, 1);
    assertEquals(controls.tokens?.name, "tokens");
  });

  await test.step("appends map to an existing object group and keeps the other tools", () => {
    const bank = { name: "bank", title: "Bank", order: 10 };
    const shipyard = { name: "shipyard", title: "Shipyard", order: 20 };
    const controls: Record<string, Group> = {
      notes: { name: "notes", order: 4, tools: {} },
      traveller: {
        name: "traveller",
        title: "Traveller",
        icon: "fa-solid fa-shuttle-space",
        order: 4,
        tools: { bank, shipyard },
      },
    };
    placeTravellerMapTool(controls, () => {});
    const tools = toolRecord(controls.traveller);
    assertEquals(tools.bank, bank);
    assertEquals(tools.shipyard, shipyard);
    assertEquals(tools.map?.name, "map");
    assertEquals(tools.map?.visible, true);
    assertEquals(tools.map?.title, "TRAVELLER_ASTROGATION.Controls.MapWindow.Title");
    assertEquals(Object.keys(tools), ["bank", "shipyard", "map"]);
    assertEquals(controls.traveller?.order, 1000);
    assertEquals(controls.traveller?.visible, true);
    assertEquals(controls.notes?.order, 4);
  });

  await test.step("does not replace a map tool that is already on the object group", () => {
    const existing = { name: "map", title: "Map", order: 30 };
    const controls = {
      traveller: { name: "traveller", tools: { bank: { name: "bank" }, map: existing } },
    };
    placeTravellerMapTool(controls, () => {});
    assertEquals(controls.traveller.tools.map, existing);
    assertEquals(Object.keys(controls.traveller.tools), ["bank", "map"]);
  });

  await test.step("extends a group stored under another key when its name is traveller", () => {
    const controls: Record<string, Group> = {
      shared: { name: "traveller", tools: { bank: { name: "bank" } } },
    };
    placeTravellerMapTool(controls, () => {});
    assertEquals(controls.traveller, undefined);
    assertEquals(toolRecord(controls.shared).bank?.name, "bank");
    assertEquals(toolRecord(controls.shared).map?.name, "map");
    assertEquals(controls.shared?.order, 1000);
  });

  await test.step("creates the group at the end of an array control list", () => {
    const controls: Group[] = [
      { name: "tokens", tools: [] },
      { name: "notes", tools: [] },
    ];
    placeTravellerMapTool(controls, () => {});
    assertEquals(controls.map((group) => group.name), ["tokens", "notes", "traveller"]);
    const group = controls[2];
    assertEquals(group?.title, "Traveller");
    assertEquals(group?.icon, "fa-solid fa-shuttle-space");
    assertEquals(group?.order, 1000);
    assertEquals(group?.visible, true);
    const tools = toolList(group);
    assertEquals(tools.map((tool) => tool.name), ["map"]);
    assertEquals(tools[0]?.title, "TRAVELLER_ASTROGATION.Controls.MapWindow.Title");
    assertEquals(tools[0]?.icon, "fa-solid fa-map");
    assertEquals(tools[0]?.order, 30);
    assertEquals(tools[0]?.visible, true);
    assertEquals(tools[0]?.button, true);
  });

  await test.step("moves an existing array group to the end and keeps its tools", () => {
    const controls: Group[] = [
      { name: "tokens", tools: [] },
      {
        name: "traveller",
        title: "Traveller",
        tools: [{ name: "bank" }, { name: "shipyard" }],
      },
      { name: "notes", tools: [{ name: "toggle" }] },
    ];
    placeTravellerMapTool(controls, () => {});
    placeTravellerMapTool(controls, () => {});
    assertEquals(controls.map((group) => group.name), ["tokens", "notes", "traveller"]);
    assertEquals(toolList(controls[2]).map((tool) => tool.name), ["bank", "shipyard", "map"]);
    assertEquals(toolList(controls[1]), [{ name: "toggle" }]);
    assertEquals(controls.filter((group) => group.name === "traveller").length, 1);
  });

  await test.step("leaves an array map tool that is already present", () => {
    const existing = { name: "map", title: "kept" };
    const controls: Group[] = [
      { name: "traveller", tools: [{ name: "bank" }, existing] },
      { name: "notes", tools: [] },
    ];
    placeTravellerMapTool(controls, () => {});
    assertEquals(controls.map((group) => group.name), ["notes", "traveller"]);
    assertEquals(toolList(controls[1]), [{ name: "bank" }, existing]);
  });

  await test.step("ignores a control list that is neither an array nor an object", () => {
    placeTravellerMapTool(null, () => {});
    placeTravellerMapTool(undefined, () => {});
    placeTravellerMapTool("tokens", () => {});
  });
});

/** Tools stored as a record. */
function toolRecord(group: Group | undefined): Record<string, Tool> {
  const tools = group?.tools;
  if (!tools || Array.isArray(tools)) return {};
  return tools;
}

/** Tools stored as an array. */
function toolList(group: Group | undefined): Tool[] {
  const tools = group?.tools;
  return Array.isArray(tools) ? tools : [];
}
