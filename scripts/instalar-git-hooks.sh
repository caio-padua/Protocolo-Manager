#!/bin/sh
# Instala os hooks versionados em scripts/git-hooks em .git/hooks.
ROOT="$(git rev-parse --show-toplevel)" || exit 0
mkdir -p "$ROOT/.git/hooks"
cp "$ROOT/scripts/git-hooks/pre-commit" "$ROOT/.git/hooks/pre-commit"
chmod +x "$ROOT/.git/hooks/pre-commit" "$ROOT/scripts/check-arquivos-grandes.mjs"
echo "git hooks instalados (pre-commit: limite 500 KB)"
