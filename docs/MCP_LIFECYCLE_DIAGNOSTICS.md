# MCP lifecycle diagnostics

PILAH's local diagnostic verifies both supported MCP protocol eras over stdio.

## Run

From a source checkout:

```sh
npm run mcp:check
# or
node scripts/mcp-check.mjs
```

The probe starts the repository's own `src/mcp.mjs` process in isolated temporary user-data roots. It does not read or modify the user's existing PILAH database, settings or Antigravity host registry.

## Protocol coverage

The diagnostic runs six independent process probes:

1. Modern MCP `2026-07-28`: `server/discover` with the required per-request `_meta` envelope, followed by `tools/list` with the same protocol metadata.
2. Legacy MCP `2024-10-07` (historical draft), `2024-11-05`, `2025-03-26`, `2025-06-18`, and `2025-11-25`: `initialize`, `notifications/initialized`, then `tools/list`.

The modern probe verifies:
- `supportedVersions` advertises `2026-07-28`;
- tools and resources capabilities are present;
- `resultType: complete` is included on successful results;
- server identity is returned through `_meta.io.modelcontextprotocol/serverInfo`;
- discovery and list-result cache hints are well-formed;\n- `tools/list` is publicly cacheable, while `resources/read` is private and immediately stale;
- all four public tools are present exactly once.

The legacy probes verify the negotiated handshake version and the same four-tool inventory. Legacy result envelopes remain unchanged and do not include modern-only metadata.

PILAH implements the modern core tools/resources subset over stdio. It does **not** claim Streamable HTTP, the Tasks extension, subscriptions, or multi-round-trip server-to-client interactions. Those capabilities are not advertised.

## Optional schema compatibility profile

The default server advertises the complete standard schema. For controlled comparison with hosts that reject selected JSON Schema constraint keywords, run:

```sh
PILAH_MCP_SCHEMA_PROFILE=minimal npm run mcp:check
```

The minimal projection omits only `maxLength`, `minimum`, `maximum`, `maxItems` and the non-validating `default` annotation. PILAH's runtime argument validator continues enforcing all supported runtime limits. Schema constraints that the runtime validator does not independently enforce remain advertised. The option is diagnostic and opt-in; it is not a default change or proof that a particular Antigravity version requires this profile.

## Evidence boundary

A passing six-probe matrix proves only that the local source checkout can serve the tested modern and legacy stdio contracts. It does **not** prove that Antigravity loaded the plugin, negotiated the modern era, registered the eager tool, exposed lazy schemas to the model, inherited tools into a subagent, or selected/invoked a tool. Those remain separate installed-host checks in [HOST_VALIDATION.md](HOST_VALIDATION.md).

Interpret failures narrowly:

- `plugin_mcp_config_invalid`: local plugin manifest does not point to the expected entrypoint.
- `mcp_discovery_failed`: modern discovery did not return a complete result.
- `modern_protocol_not_advertised`: modern discovery omitted the supported protocol version.
- `modern_result_type_missing`: a modern successful result omitted its required discriminator.
- `modern_server_identity_missing`: modern result metadata omitted server identity.
- `mcp_initialize_failed`: a legacy process did not negotiate the requested handshake version.
- `tools_list_failed`: the server did not return a usable tool inventory.
- `expected_tools_missing`: one or more public tool definitions are absent.
- `configured_eager_tool_not_advertised`: an eager config entry is not in the server's own tool list.

This diagnostic intentionally does not modify Antigravity settings, restart the IDE, grant permissions, or retry tool calls. It is safe to run before collecting H01–H06 host evidence.
