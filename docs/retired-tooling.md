# Retired tooling

Several pieces this package once shipped are gone as breaking changes with no in-repo replacement:

- **acpx flows** — the five entrypoints `openspec-groom`, `openspec-implement`, `openspec-verify`, `openspec-finalize`, and `openspec-all`, plus the `acpx-flow` authoring skill.
- **OpenSpec workflow skills** — `openspec-review`, `openspec-propose-issue`, `orc-openspec-groom`, `orc-openspec-implement`, `orc-openspec-verify`, `orc-issue-to-pr`, and `cleanup-merged-issues`, together with the OpenSpec specs, change history, and manual semantic suites that supported them.

`pr-review-repair`, documented in the [main README](../README.md), is the surviving skill.

## pi-acp package

The `pi-acp` package is retired as a breaking change: the `packages.<system>.pi-acp` and `checks.<system>.pi-acp` outputs, the carried `mcp-config.patch` and `nix-tests.patch`, and the tests they shipped are gone. Nothing in the repository replaces it.

It was a pinned build of upstream [pi-acp](https://github.com/svkozak/pi-acp) v0.0.34 whose patch wired ACP `session/new` `mcpServers` into Pi for ptah's typed-results channel, because upstream accepts and stores those servers without delivering them. That gap is still open upstream — [PR #164](https://github.com/svkozak/pi-acp/pull/164) proposes the same delivery — so an ACP client's MCP servers reach Pi only through the client's own `~/.pi/agent/mcp.json` or the project's `.pi/mcp.json`.

The last revision carrying the package is `277a92d`. Pin that rev to keep building it:

```bash
nix build github:patextreme/agent-mod/277a92d#pi-acp
```

## Ollama Usage extension

The `pi-ollama-usage` extension is retired as a breaking change: the `ollama: <session>% / <weekly>%` footer slot, the `/ollama-usage-refresh` command, and the flake output are gone. Nothing in the repository replaces it.

It parsed the undocumented `GET /api/balance` endpoint behind the ollama.com dashboard. Keeping that trustworthy requires a live Ollama Cloud account to poll the endpoint against, and the maintainer no longer has one; an unverified poller against an undocumented endpoint is guesswork.

The last revision carrying the extension is `357ca03`. Pin that rev to keep building it:

```bash
nix build github:patextreme/agent-mod/357ca03#pi-ollama-usage
```
