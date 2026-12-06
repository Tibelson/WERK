#!/usr/bin/env bash
# PostToolUse hook: after editing a USSD screen, warn if any CON/END string literal exceeds 160 chars.
input=$(cat)
file=$(printf '%s' "$input" | jq -r '.tool_input.file_path // empty')
case "$file" in
  */channels/ussd/screens/*.ts) ;;
  *) exit 0 ;;
esac
[ -f "$file" ] || exit 0

long=$(grep -oE "[\`'\"](CON|END) [^\`'\"]*[\`'\"]" "$file" | awk 'length($0) - 2 > 160 { print length($0) - 2 ": " $0 }')
if [ -n "$long" ]; then
  echo "USSD screen over 160 characters in $file:" >&2
  echo "$long" >&2
  exit 2
fi
exit 0
