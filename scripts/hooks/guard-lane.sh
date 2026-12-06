#!/usr/bin/env bash
# PreToolUse hook: keeps a Claude session inside one part of the codebase.
# Set the focus with WERK_LANE when starting Claude, e.g.  WERK_LANE=android claude
# Unset or "all" = no restriction (use this for openapi.yaml / migrations / cross-cutting work).
# Exit 2 = block the edit; stderr is shown to Claude.

input=$(cat)
file=$(printf '%s' "$input" | jq -r '.tool_input.file_path // empty')
[ -z "$file" ] && exit 0

lane="${WERK_LANE:-}"
{ [ -z "$lane" ] || [ "$lane" = "all" ]; } && exit 0

# Make the path relative to the project root
rel="${file#"$CLAUDE_PROJECT_DIR"/}"

# Any lane may note changes it needs elsewhere
[ "$rel" = "docs/requests.md" ] && exit 0

case "$lane" in
  identity)  allowed="backend/src/modules/identity/ backend/src/shared/auth/" ;;
  jobs)      allowed="backend/src/modules/jobs/ backend/src/modules/tasks/ backend/src/modules/payments/" ;;
  channels)  allowed="backend/src/channels/ backend/src/modules/notifications/ backend/src/shared/idempotency/" ;;
  web)       allowed="web/" ;;
  android)   allowed="android/" ;;
  ios)       allowed="ios/" ;;
  *) echo "Unknown WERK_LANE '$lane'. Valid: identity, jobs, channels, web, android, ios, all. See docs/lanes.md" >&2; exit 2 ;;
esac

for prefix in $allowed; do
  case "$rel" in "$prefix"*) exit 0 ;; esac
done

echo "Blocked: lane '$lane' may not edit '$rel'. Allowed: $allowed. Note the change in docs/requests.md, or restart without WERK_LANE to make it." >&2
exit 2
