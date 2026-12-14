# PILAH CLI Architecture Guide

**Version:** 1.5.0  

---

## Command Dispatcher (`scripts/pilah.mjs`)

PILAH CLI provides a machine-readable pipe interface and diagnostic suite:

```bash
# 1. Inspect workspace context graph
node scripts/pilah.mjs inspect <workspace>

# 2. Extract code skeleton with AST signature distillation
node scripts/pilah.mjs skeleton --distill <workspace> <file...>

# 3. Apply command-aware output compression
node scripts/pilah.mjs filter --compress <file>

# 4. Mask historical tool output
node scripts/pilah.mjs filter --mask-history

# 5. Retrieve raw uncompressed Tee output
node scripts/pilah.mjs filter --raw <id>

# 6. Generate managed agent manifest
node scripts/pilah.mjs managed-agent --id <name> --description <desc>

# 7. Diagnostics and native preflight host check
node scripts/pilah.mjs doctor
node scripts/pilah.mjs host-check
```
