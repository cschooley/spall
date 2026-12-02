---
name: proof-of-concept
description: Build a standalone, non-destructive proof of a candidate in the sandbox, and save it as a task artifact (save_poc).
---
# Build a proof of concept (non-destructive)

A PoC shows the bug is real and reproducible, and nothing more. It never
harms the target, exfiltrates data, or persists. Build it in the sandbox,
then hand it back with `save_poc`.

1. **Read the candidate first.** Open its evidence (the exchanges it was
   flagged on) and be sure you understand the one thing it claims. You are
   proving that claim, not hunting for new bugs.
2. **Prove, don't harm.** Pick the smallest action that demonstrates it:
   - XSS: show `document.domain` (or a harmless `print`), never a cookie
     stealer, keylogger, or anything that calls out.
   - IDOR / broken access control: read one record that should be denied
     you, and show the ownership field proving it isn't yours. Never write,
     update, or delete.
   - SQL injection: read a harmless value (a version string, a boolean
     difference), never `DROP`/`UPDATE`/`DELETE`, no stacked queries, no
     long time delays.
   - SSRF / open redirect: point at a sink you control (your OOB payload),
     never an internal metadata endpoint you then act on.
   - Command injection / RCE: prove it without writing to the target where
     you can. In order of preference: run a read-only command whose output
     reflects back (`id`, `whoami`, `uname -a`); if the injection is blind,
     elicit an **OOB callback** (`; curl http://<your-oob-payload>/`) or a
     **timing** signal (`; sleep 10`). All three are observe-only — nothing
     is left on the target.
   **If — and only if — a proof genuinely requires a write** (a blind
   injection with no reflected output, no OOB egress, and no reliable timing
   signal), you may write a single marker and read it back, under every one of
   these limits:
   - **Benign content**: a unique marker string (`echo spall-<nonce> > …`),
     never a payload.
   - **Non-executable**: a `.txt`-style marker you then GET. Writing a
     `.php`/`.jsp`/`.aspx` — anything that becomes a command interface — is a
     webshell. That is persistence, not proof: out of scope, never do it.
   - **A unique path you chose**, never overwriting a real file.
   - **Clean up** what you wrote, and say in the proof that you did.
   A write is a destructive-class action: the gate pauses it for the tester.
   Let it — don't look for a way around the pause.
3. **Build it in the sandbox.** Use `run_in_sandbox` to assemble the proof —
   a short script, a `curl` sequence, a minimal HTML page. Keep it readable:
   the tester will review it. Each unsafe send through the gate still asks a
   human first; nothing leaves scope.
4. **Make it reproducible — lead with a block the reader can paste.** The
   single most convincing part of the proof is a self-contained command block
   a developer pastes into a terminal and watches run. Put one near the top,
   clearly delimited (a fenced ```sh block), under these rules:
   - **One block, paste-and-run.** No prose between the commands — the reader
     selects the whole block and runs it as a unit. Set a variable once
     (`URL="…"`) and reuse it.
   - **Expected output inline, as comments.** Each command is preceded or
     followed by a `# expect: …` line, so the reader knows what proves it.
   - **Include the control.** If the finding is a bypass (a filter that
     *should* have blocked it), put the blocked case in the same block
     (`# expect: 403`) so the contrast is self-evident.
   - **Only the non-destructive commands from step 2** — the same `curl`/
     observe-only steps you already ran, nothing new.

   Example shape:
   ```sh
   # PoC — <one-line claim> (<candidate id>, <WSTG rule>)
   URL="http://target/path"
   curl -s -o out.bin "$URL" -w 'HTTP %{http_code}  %{size_download} bytes\n'   # expect: HTTP 200  3246 bytes
   head -c8 out.bin | xxd                                                        # expect magic: 03d9a29a 67fb4bb5
   sha256sum out.bin                                                             # expect: 612ce2ab…684
   curl -s -o /dev/null -w '%{http_code}\n' "http://target/blocked-sibling"      # control — expect: 403
   ```

   Below the block, keep the exact request/response excerpt that proves it and
   one line on what a reader should see. Assume the tester runs it once, months
   from now.
5. **Save it.** Call `save_poc` with that proof as its text. It becomes a
   task artifact the tester opens; it is not a finding (propose_finding
   stays for that). Then `report` what you proved and, plainly, what you
   deliberately did not touch.
