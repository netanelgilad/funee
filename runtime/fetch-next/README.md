# Fetch Next Runtime Scaffold

This directory is preparatory only. Nothing here is loaded by funee yet.

Purpose:

- Stage a Deno-style fetch architecture without touching the active fetch implementation.
- Keep adapted algorithms in small files that can later be introduced one behavior at a time.
- Provide a clear boundary between Fetch Standard behavior in JavaScript and HTTP transport in Rust.

Planned load order:

1. `infra.js`
2. `headers.js`
3. `body.js`
4. `request.js`
5. `response.js`
6. `fetch.js`
7. `bootstrap.js`

Planned Rust counterpart:

- `rust_ops_plan.rs.txt` describes the resource-oriented ops. It is intentionally not Rust source and is not compiled.

Integration rule:

- Do not wire this directory into `src/run_js.rs` while another agent is working on the active fetch path.
- Promote one file/behavior at a time under the repository TDD workflow.
