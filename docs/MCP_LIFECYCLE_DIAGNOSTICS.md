# MCP lifecycle diagnostics

PILAH now includes a local, isolated probe for the plugin's MCP stdio contract.

## Run

From a source checkout:

```sh
npm run mcp:check
# or
node scripts/mcp-check.mjs
```

The probe starts the repository's own `src/mcp.mjs` process and sends the
MCP lifecycle in order: `initialize`, the `notifications/initialized`
notification, then `tools/list`. It creates an isolated temporary `HOME`,
`USERPROFILE`, application-data roots and plugin data directory for SQLite
startup, then removes the temporary tree after the child exits. It does not
read or modify the user's existing PILAH database, settings or host registry.

- `mcp_config.json` points to the expected plugin-local MCP entrypoint;
- the server negotiates the pinned compatibility protocol;
- all four public tools are advertised exactly once;
- configured eager tools are present in the server's advertised tool list;
- eager/lazy registration and serialized schema sizes are reported.

The output is a bounded JSON report. It does not print raw stderr, workspace
paths, prompts, tool arguments or source content.

## Optional schema compatibility profile

The default server advertises the complete standard schema. For controlled
comparison with hosts that reject selected JSON Schema constraint keywords,
run:

```sh
PILAH_MCP_SCHEMA_PROFILE=minimal npm run mcp:check
```

The minimal projection omits only `maxLength`, `minimum`, `maximum`,
`maxItems` and the non-validating `default` annotation. PILAH's runtime
argument validator continues enforcing all supported runtime limits. Schema
constraints that the runtime validator does not independently enforce remain
advertised. The option is diagnostic and opt-in; it is not a default change
or proof that a particular Antigravity version requires this profile.

## Evidence boundary

A `passed` result proves only that the local source checkout can start its
MCP server and satisfy its own stdio contract. It does **not** prove that
Antigravity loaded the plugin, registered the eager tool, exposed the lazy
schemas to the model, inherited tools into a subagent, or selected/invoked a
tool. Those remain separate installed-host checks in
[HOST_VALIDATION.md](HOST_VALIDATION.md).

Interpret failures narrowly:

- `plugin_mcp_config_invalid`: local plugin manifest does not point to the
  expected entrypoint.
- `mcp_initialize_failed`: local server did not negotiate the supported
  protocol requested by this probe.
- `tools_list_failed`: local server did not return a usable tool inventory.
- `expected_tools_missing`: one or more public tool definitions are absent.
- `configured_eager_tool_not_advertised`: an eager config entry is not in
  the server's own tool list.

This diagnostic intentionally does not modify Antigravity settings, restart
the IDE, grant permissions, or retry tool calls. It is safe to run before
collecting H01–H06 host evidence.
