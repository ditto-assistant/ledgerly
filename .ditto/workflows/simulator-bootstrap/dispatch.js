/* global tools -- provided by the Ditto workflow script runtime */
// Starts one Ditto Code job that runs the simulator-bootstrap plan.
//
// REPO is this repository (repoworkflows.Render fills it in on install). HARNESS and MODEL choose the coding agent: "pi"
// runs on Ditto tokens with the frontier model below; "claude-code" or
// "codex" run on your own connected account (Settings -> API Keys).
const REPO = "https://github.com/ditto-assistant/ledgerly"
const HARNESS = "pi"
const MODEL = "anthropic/claude-opus-5.5"

// A copied template must name its own repository before it can run.
if (REPO.indexOf("OWNER/REPO") !== -1) {
  throw new Error("simulator-bootstrap: set REPO in .ditto/workflows/simulator-bootstrap/dispatch.js to this repository's GitHub URL")
}

return tools.execute_agent_job({
  repo_url: REPO,
  harness: HARNESS,
  model: MODEL,
  prompt: [
    "Generate a Ditto simulator for " + REPO + " and open one pull request.",
    "Follow .ditto/workflows/simulator-bootstrap/RUNBOOK.md exactly. It runs the eight steps in .ditto/workflows/simulator-bootstrap/plan.toml in order, with the prompts in .ditto/workflows/simulator-bootstrap/prompts/.",
    "Fictional data only. Never loosen the app's own schemas. Never read .env files or use secrets.",
  ].join("\n"),
})
