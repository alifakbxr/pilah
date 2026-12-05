# Clean reinstall on Antigravity

This procedure resets PILAH-owned state without deleting project source or Antigravity conversation history.

## Before starting

1. Close the Antigravity App/IDE and any agy sessions. This avoids moving a SQLite database while a hook or MCP process still has it open.
2. From the currently installed PILAH directory, disable the optional global Context Guardian hook. This is a no-op when it was never enabled and removes only the PILAH-owned hook entry:

```bash
node scripts/context-guardian.mjs disable
```

3. Run the reset utility. It defaults to a dry run and does not modify anything.

```bash
cd ~/.gemini/config/plugins/pilah
node scripts/reset-local.mjs
```

Review every path in targets. The utility may identify:

- ~/.config/pilah (database, workspace grants, settings and caches)
- Retired predecessor data locations used by earlier PILAH versions
- Known Antigravity plugin_data/pilah locations
- Explicit PILAH_DATA_DIR or PLUGIN_DATA locations when they are available in the current environment

It does not remove the plugin installation directory, project workspaces, Antigravity conversations, IDE trust state, or unrelated plugin data.

## Move PILAH state out of active locations

After reviewing the dry-run output:

```bash
node scripts/reset-local.mjs --confirm-reset
```

The utility moves detected PILAH-owned state to a timestamped backup under:

```
~/.local/share/pilah-reset-backups/
```

It does not permanently delete the backup. Keep it until the new installation has been verified.

## Reinstall from the reviewed source

Uninstall the old plugin and install directly from the GitHub repository. Do not use the npm package for this reset; the repository is the source of the current plugin build.

```bash
agy plugin uninstall pilah
# Uninstall may remove the directory that your terminal is currently inside.
cd ~
agy plugin install https://github.com/alifakbxr/pilah
agy plugin validate "$HOME/.gemini/config/plugins/pilah" --strict --json
agy plugin list --json
```

Then verify the installed source and the Node runtime that Antigravity will inherit:

```bash
cd ~/.gemini/config/plugins/pilah
node -e "const p=require('./package.json'); const m=require('./plugin.json'); if(p.version!==m.version) process.exit(1); console.log('PILAH '+p.version)"
command -v node
node --version
npm test
npm run mcp:check
node scripts/pilah.mjs doctor
node scripts/pilah.mjs host-check
```

The install should be version-aligned with package.json and plugin.json. The plugin's MCP server should expose the four lazy tools: pilah_context, pilah_impact, pilah_verify, and pilah_evidence.

The standalone Antigravity desktop process may not inherit NVM initialization from an interactive terminal. On Linux, if Node comes from NVM, initialize NVM and select Node 26.13.1 (or another supported version at least 22.13.0) before launching the IDE from that same shell. Do not hardcode a personal NVM path in the plugin manifest. See System Compatibility for the runtime boundary.

## First-run acceptance

1. Start Antigravity again and open a trusted project workspace.
2. Inspect the installed plugin and confirm its lifecycle hooks are enabled in the Antigravity Customizations UI.
3. Confirm the PILAH MCP server is listed and its four tools are discoverable.
4. In the project terminal, authorize and index the workspace explicitly:

```bash
node ~/.gemini/config/plugins/pilah/scripts/pilah.mjs allow "$PWD"
node ~/.gemini/config/plugins/pilah/scripts/pilah.mjs inspect "$PWD"
```

5. Open the PILAH dashboard and use Refresh. The graph should now show the indexed workspace. The activity and task panels remain evidence-based: they only show records that were actually persisted. A blank activity panel is not proof of a broken install; first confirm that a hook heartbeat exists and that the selected workspace is authorized.
6. Start a conversation, continue it, and check that the active session timestamp changes. `PreInvocation` and `PostInvocation` refresh the same session identity, including Continue Chat, when the host supplies the expected event payload.

## Important behavior

- The default data directory is ~/.config/pilah/data. Hooks and MCP use this same process-independent location.
- PILAH_DATA_DIR is an explicit override. For the clean default installation, remove it from your shell and desktop-launch environment before starting Antigravity. If you intentionally keep it, the exact same value must be inherited by hook and MCP processes.
- PLUGIN_DATA is not used as the default data directory because Antigravity documents it for plugin MCP server processes, not as a shared hook/MCP environment contract. A previous plugin-private database is considered a migration source when safe to do so.
- PILAH defaults to **On-Demand** mode. Installing the plugin does not automatically scan every project or populate the source graph. Run an explicit inspect/context operation for each authorized workspace. To test proactive guidance, enable it explicitly with `node scripts/pilah.mjs mode always-on`; verify with `node scripts/pilah.mjs mode status`. The standalone command `node scripts/pilah.mjs status` is unsupported.
- Always-On injects a short native-first policy at `SessionStart` and enables high-confidence Skill hints at `PreInvocation`; it does not automatically call any MCP tool. All four MCP tools remain lazy. A workspace must be authorized for Skill guidance and workspace-scoped MCP access.
- A full reset clears active workspace grants and user mode settings. Re-authorize each project and re-enable Always-On after reinstall if that is the intended test configuration. The reset backup is retained under `~/.local/share/pilah-reset-backups/` until the fresh install is accepted.
- A passing local MCP check proves stdio and schema compatibility only. It does not prove that the Antigravity host loaded the plugin, selected a tool, or executed a lifecycle hook. Those require the first-run acceptance steps above.
