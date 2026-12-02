/** Name of the shared Traveller group on the left toolbar. */
const GROUP_NAME = "traveller";
/** Title shown for that group. */
const GROUP_TITLE = "Traveller";
/** Icon for the shared group. */
const GROUP_ICON = "fa-solid fa-shuttle-space";
/** High order so an object-shaped control list renders this group last. */
const GROUP_ORDER = 1000;

/** Name of this module's tool inside the shared group. */
const TOOL_NAME = "map";
/** Icon for the map tool. */
const TOOL_ICON = "fa-solid fa-map";
/** Order of the map tool among the shared group's tools. */
const TOOL_ORDER = 30;

interface MapTool {
  name: string;
  title: string;
  icon: string;
  order: number;
  visible: true;
  button: true;
  onChange: () => void;
}

interface SceneGroup {
  name?: string;
  title?: string;
  icon?: string;
  order?: number;
  visible?: boolean;
  tools?: unknown;
}

/**
 * Add the Map button to the shared Traveller scene control.
 * Creates the group when it is missing. An existing group keeps its other tools.
 * Array controls are reordered so the group is last. Object controls use order 1000.
 */
export function placeTravellerMapTool(controls: unknown, openMap: () => void): void {
  if (Array.isArray(controls)) {
    placeOnArray(controls, openMap);
    return;
  }
  if (isRecord(controls)) placeOnRecord(controls, openMap);
}

/** Foundry v11 passes the scene controls as an array. */
function placeOnArray(controls: unknown[], openMap: () => void): void {
  const index = controls.findIndex((entry) => groupName(entry) === GROUP_NAME);
  if (index === -1) {
    controls.push(createGroup(openMap, true));
    return;
  }
  const group = controls[index] as SceneGroup;
  group.order = GROUP_ORDER;
  group.visible = true;
  addTool(group, mapTool(openMap), true);
  if (index !== controls.length - 1) {
    controls.splice(index, 1);
    controls.push(group);
  }
}

/** Foundry v13 and v14 pass the scene controls as a record sorted by order. */
function placeOnRecord(controls: Record<string, unknown>, openMap: () => void): void {
  const existing = findRecordGroup(controls);
  if (!existing) {
    controls[GROUP_NAME] = createGroup(openMap, false);
    return;
  }
  existing.order = GROUP_ORDER;
  existing.visible = true;
  addTool(existing, mapTool(openMap), false);
}

/** A new Traveller group that contains only the map tool. */
function createGroup(openMap: () => void, toolsAsArray: boolean): SceneGroup {
  const tool = mapTool(openMap);
  return {
    name: GROUP_NAME,
    title: GROUP_TITLE,
    icon: GROUP_ICON,
    order: GROUP_ORDER,
    visible: true,
    tools: toolsAsArray ? [tool] : { [TOOL_NAME]: tool },
  };
}

/** The button that opens the existing map window. */
function mapTool(openMap: () => void): MapTool {
  return {
    name: TOOL_NAME,
    title: "TRAVELLER_ASTROGATION.Controls.MapWindow.Title",
    icon: TOOL_ICON,
    order: TOOL_ORDER,
    visible: true,
    button: true,
    onChange: openMap,
  };
}

/** Append Map when the group does not already have it. Other tools stay put. */
function addTool(group: SceneGroup, tool: MapTool, toolsAsArray: boolean): void {
  const tools = group.tools;
  if (Array.isArray(tools)) {
    if (!tools.some((entry) => toolName(entry) === tool.name)) tools.push(tool);
    return;
  }
  if (isRecord(tools)) {
    if (recordHasTool(tools, tool.name)) return;
    tools[tool.name] = tool;
    return;
  }
  group.tools = toolsAsArray ? [tool] : { [tool.name]: tool };
}

/**
 * The shared group, found by its object key or by its name.
 * The key wins so a group Bank or Shipyard already created is the one we extend.
 */
function findRecordGroup(controls: Record<string, unknown>): SceneGroup | null {
  const direct = controls[GROUP_NAME];
  if (isRecord(direct)) return direct;
  for (const entry of Object.values(controls)) {
    if (groupName(entry) === GROUP_NAME) return entry as SceneGroup;
  }
  return null;
}

/** Name of a scene-control group, when the value is a group object. */
function groupName(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined;
  return typeof value.name === "string" ? value.name : undefined;
}

/** Name of a scene-control tool, when the value is a tool object. */
function toolName(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined;
  return typeof value.name === "string" ? value.name : undefined;
}

/** True when a tool record already has a tool with this name. */
function recordHasTool(tools: Record<string, unknown>, name: string): boolean {
  if (isRecord(tools[name])) return true;
  return Object.values(tools).some((entry) => toolName(entry) === name);
}

/** A plain object, which is the shape of one scene control and of its tool record. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
