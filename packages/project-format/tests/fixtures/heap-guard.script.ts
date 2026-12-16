import { parseProjectFile } from "../../src/pipeline.js";
import fullProject from "./v1/project-full.json" with { type: "json" };

const WAYPOINT_COUNT = 4_000_000;

const project = structuredClone(fullProject);
project.connections[0]!.waypoints = Array.from({ length: WAYPOINT_COUNT }, (_value, index) => index * 5);
const result = parseProjectFile(project);
process.stdout.write(result.ok ? "ok" : JSON.stringify(result));
