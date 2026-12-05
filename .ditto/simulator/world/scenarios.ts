import defaultScenario from "../scenarios/default.json";
import emptyScenario from "../scenarios/empty.json";
import largeAccountScenario from "../scenarios/large-account.json";
import newUserScenario from "../scenarios/new-user.json";
import { ScenarioFile } from "./schema";

/** Every scenario, by name. Keep in sync with [simulator] scenarios in .ditto/config.toml (the fixtures gate checks). */
export const SCENARIOS: Record<string, ScenarioFile> = {
  default: ScenarioFile.parse(defaultScenario),
  empty: ScenarioFile.parse(emptyScenario),
  "new-user": ScenarioFile.parse(newUserScenario),
  "large-account": ScenarioFile.parse(largeAccountScenario),
};
