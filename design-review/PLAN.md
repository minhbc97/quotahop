# QuotaHop design refresh plan

## Direction

Make QuotaHop feel like a calm operations desk for a person coordinating a small AI team. Keep the existing Geist type and compact density; use neutral gray surfaces, quiet borders, and a single honey action color, matching the logo. Status colors retain their existing meanings. The memorable element is the guided path from choosing engines to sending the lead agent its first request; the rest of the interface stays spare.

| Token role | Direction |
| --- | --- |
| Canvas / sidebar | warm neutral, see `index.css` |
| Card / popover | `#ffffff` / `#ffffff` |
| Main text | `#17191d` |
| Muted text | `#555d69` |
| Action | honey fill with dark text; `primary-ink` for honey text and lines |

Dark mode uses the same neutral hierarchy with deep charcoal surfaces and the same honey action. Keep all content left-aligned, with compact vertical rhythm and distinct page, card, and dialog levels. At narrow desktop widths, preserve the sidebar and let page content reflow without horizontal scrolling.

## What to take from T3

Take the restrained control sizing, neutral surface steps, visible focus, concise settings rows, and the three-part add-engine dialog. These solve QuotaHop's current visual noise and explain setup without coachmarks. Keep existing component APIs and use the project's shadcn primitives. Do not copy T3 layouts, wording, logo, or brand. Leave out remote access, per-thread provider switching, and Git actions because QuotaHop is a local team coordinator with a lead agent, shared task flow, and quota failover.

## Navigation

Order the main navigation by the user's work: Home, Inbox, Tasks, Agents, Engines, Reports, Workflows, Settings. Keep the Needs you count visible on Inbox. Settings uses grouped left navigation, label search, and a `Settings /` breadcrumb. Engine configuration belongs in Engines; workspace and behavior preferences remain in Settings.

## First-run flow

Show setup when a workspace has no lead agent, and make it available later from Settings:

1. Welcome: explain the hub and lead agent in two plain sentences.
2. Engines: show detected CLI tools and unknown sign-in state; choose a main engine and fallback.
3. Project: name the workspace and choose repo and worktree folders.
4. Lead agent: name the PM, prefill its engine, and choose a plain-language role.
5. Team: optionally add developer, reviewer, and tester from templates.
6. First request: send a message to the lead and open its Inbox thread.

Keep the existing checklist for first task and review. Add workspace-level engine defaults without rewriting existing agents; new agents inherit the defaults and can override them. Keep workflow execution unchanged; explain workflows in plain language and provide simple ordered templates.

## Milestones

1. Plan, neutral tokens, base components, and navigation shell.
2. Read-only engine status, validated workspace defaults, tests, Engines page, and add-engine dialog.
3. First-run setup and inheritance for newly created agents.
4. Settings navigation, workflow guidance/templates, checklist and coachmark cleanup; visual review, screenshots, contrast report, and full checks.
