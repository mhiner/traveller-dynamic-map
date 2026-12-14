import { useEffect, useRef, useState } from "preact/hooks";
import type { AstrogationProps, MapInstance } from "../../src/instance.tsx";
import type { MapRoute, World as MapWorld } from "../../src/world.ts";
import { loadHomeWorld } from "./home.ts";
import type { ChartShip } from "../../src/ui/shipMark.ts";
import { bordersShown, consumeMapFocus, consumeWindowFocus, exploreFilters, mapFocus, mapWindowFocus, replaceFilters, reportMapView, reportSelection, selectedWorld, selectionNotice, setBorders, setShips, shipsShown, subscribeExplore, type MapFocus } from "./astro.ts";
import { loginChartCenter, recallScene, rememberCamera, rememberQuery, restoredScene } from "./sceneState.ts";
import { openShipActor, resolveShipMarks, shipsAtSystems, watchShipActors, type SystemShip } from "./shipMarks.ts";

interface Memory {
  currentWorld: MapWorld | null;
  destination: MapWorld | null;
  route: MapRoute | null;
  homeName: string;
}

/** Location, destination, and route kept when the screen remounts. */
const memory: Memory = {
  currentWorld: null,
  destination: null,
  route: null,
  homeName: ""
};

/** The home-world load still in flight. A newer name cancels the result of an older one. */
let homeRequest = 0;

/** The world the map is currently treating as the ship's location. */
export function currentMapWorld(): MapWorld | null {
  return memory.currentWorld;
}

/** A selected world the map can open on. A focus without coordinates is not one. */
function worldFromFocus(focus: MapFocus): MapWorld | null {
  if (focus.worldX === null || focus.worldY === null || !focus.sector || !focus.hex || !focus.name) return null;
  return {
    id: `${focus.sector}|${focus.hex}`,
    name: focus.name,
    sector: focus.sector,
    hex: focus.hex,
    uwp: "",
    tradeCodes: [],
    zone: "green",
    worldX: focus.worldX,
    worldY: focus.worldY,
    manual: false,
  };
}

/** The selected world, centered, with no saved camera or find text. */
function freeRestore(): NonNullable<AstrogationProps["mapControl"]>["restore"] {
  const focus = selectedWorld();
  const world = focus ? worldFromFocus(focus) : null;
  if (!world) return null;
  return { query: "", selected: world, center: world, camera: null };
}

/** Astrogation view. Jump range, zoom, and ink come from module settings. A free camera does not read or write the scene view. */
export function Screen({ view: View, listen, homeName, jumpRating, zoomMin, zoomMax, dark, selectedOutline = false, tools = null, camera = "scene", sheetSide = "left", onCreateWorldActor }: {
  view: MapInstance["View"];
  listen: MapInstance["on"];
  homeName: string;
  jumpRating: number;
  zoomMin: number;
  zoomMax: number;
  dark: boolean;
  selectedOutline?: boolean;
  tools?: AstrogationProps["tools"];
  /** `scene` keeps the saved pan, zoom, and find text. `free` opens on the selected world and keeps its own camera. */
  camera?: "scene" | "free";
  /** Side of the chart for the system sheet. The scene keeps it on the left. */
  sheetSide?: "left" | "right";
  /** World-actor link in the summary.*/
  onCreateWorldActor?: (world: { sector: string; hex: string }) => void;
}) {
  recallScene();
  const [currentWorld, setCurrentWorld] = useState(memory.currentWorld);
  const [destination, setDestination] = useState(memory.destination);
  const [route, setRoute] = useState(memory.route);
  const [filters, setFilters] = useState(() => exploreFilters());
  const [borders, setBorderState] = useState(() => bordersShown());
  const [showShips, setShowShips] = useState(() => shipsShown());
  const [ships, setShipMarks] = useState<ChartShip[]>([]);
  const [systemShips, setSystemShips] = useState<SystemShip[]>(() => shipsAtSystems());
  const [aimed, setAimed] = useState(() => mapFocus());
  const [windowAimed, setWindowAimed] = useState(() => mapWindowFocus());
  const [picked, setPicked] = useState(() => selectionNotice());
  const homeNameRef = useRef(homeName);
  homeNameRef.current = homeName;
  memory.currentWorld = currentWorld;
  memory.destination = destination;
  memory.route = route;

  useEffect(() => {
    const stopLocation = listen("setLocation", (world) => {
      homeRequest += 1;
      memory.homeName = homeNameRef.current;
      memory.currentWorld = world;
      setCurrentWorld(world);
    });
    const stopDestination = listen("setDestination", (event) => {
      setDestination(event.world);
      setRoute(event.route);
    });
    return () => {
      stopLocation();
      stopDestination();
    };
  }, [listen]);

  useEffect(() => {
    let current = true;
    let ticket = 0;
    const loadShips = () => {
      if (current) setSystemShips(shipsAtSystems());
      const mine = ++ticket;
      void resolveShipMarks().then((marks) => {
        if (current && mine === ticket) setShipMarks(marks);
      });
    };
    loadShips();
    const stopExplore = subscribeExplore(() => {
      setFilters(exploreFilters());
      setBorderState(bordersShown());
      setShowShips(shipsShown());
      setAimed(mapFocus());
      setWindowAimed(mapWindowFocus());
      setPicked(selectionNotice());
      loadShips();
    });
    const stopActors = watchShipActors(loadShips);
    return () => {
      current = false;
      stopExplore();
      stopActors();
    };
  }, []);

  useEffect(() => {
    if (memory.homeName === homeName && memory.currentWorld) return;
    const request = ++homeRequest;
    const controller = new AbortController();
    const label = homeName.trim() || "Regina";
    loadHomeWorld(label, controller.signal)
      .then((world) => {
        if (request !== homeRequest) return;
        memory.homeName = homeName;
        memory.currentWorld = world;
        memory.destination = null;
        memory.route = null;
        setCurrentWorld(world);
        setDestination(null);
        setRoute(null);
      })
      .catch((reason: unknown) => {
        if (request !== homeRequest) return;
        if (reason instanceof DOMException && reason.name === "AbortError") return;
        const message = reason instanceof Error ? reason.message : "The home system could not be loaded.";
        ui.notifications.error(message);
      });
    return () => {
      controller.abort();
      if (homeRequest === request) homeRequest += 1;
    };
  }, [homeName]);

  const occupied = currentWorld && !currentWorld.manual && currentWorld.sector
    ? [currentWorld.sector]
    : [];
  const sceneCamera = camera === "scene";

  return (
    <div className={tools ? "shell tools-docked" : "shell"}>
      <div className="ship-body">
        <View
          jumpRating={jumpRating}
          zoomMin={zoomMin}
          zoomMax={zoomMax}
          dark={dark}
          routePlanning={false}
          selectedOutline={selectedOutline}
          sheetSide={sheetSide}
          currentWorld={currentWorld}
          destination={destination}
          route={route}
          inJump={false}
          occupiedSectors={occupied}
          tools={tools}
          mapControl={{
            filters,
            borders,
            setBorders,
            showShips,
            setShowShips: setShips,
            focus: sceneCamera ? aimed.focus : windowAimed.focus,
            focusId: sceneCamera ? aimed.focusId : windowAimed.focusId,
            setFilters: replaceFilters,
            consumeFocus: sceneCamera ? consumeMapFocus : consumeWindowFocus,
            reportView: sceneCamera ? reportMapView : undefined,
            reportSelection,
            selection: picked.selection,
            selectionId: picked.selectionId,
            chartHex: sceneCamera ? loginChartCenter(currentWorld) : null,
            ships,
            systemShips,
            openShip: openShipActor,
            createWorldActor: game.user?.isGM ? onCreateWorldActor : undefined,
            restore: sceneCamera ? restoredScene() : freeRestore(),
            reportQuery: sceneCamera ? rememberQuery : undefined,
            reportCamera: sceneCamera ? rememberCamera : undefined,
          }}
        />
      </div>
    </div>
  );
}
