# PILAH Runtime Lifecycle Guide

**Version:** 1.5.0  

---

## 9-State Lifecycle Pipeline

PILAH tracks runtime execution through an atomic state file (`pilah-runtime-status.json`):

1. **`Enabled`:** Plugin loaded and ready.
2. **`Idle`:** Waiting for user input or host event.
3. **`Analyzing`:** Processing prompt or task complexity.
4. **`Preparing Context`:** Computing context graph delta or file slices.
5. **`Executing`:** Tool execution in progress with Tee raw output capture.
6. **`Verifying`:** Running post-tool integrity or test output checks.
7. **`Completed`:** Turn finished successfully.
8. **`Error`:** Runtime exception or tool error captured.
9. **`Disabled`:** Plugin explicitly suspended.

Auto-demotion: Active states automatically demote to `Idle` after 5 minutes of inactivity.
