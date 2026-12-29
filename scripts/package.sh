#!/bin/sh
# Writes SHA256SUMS over the committed files, builds the ZIP next to the repository, and checks an extracted copy.
# Usage: package.sh VERSION, with everything committed except SHA256SUMS itself.
set -eu
cd "$(dirname "$0")/.."
name=$(basename "$PWD"); : "${1:?version}"
[ -z "$(git status --porcelain | grep -v ' SHA256SUMS$' || true)" ] || { echo "commit first" >&2; exit 1; }
git ls-files -z | grep -zvx SHA256SUMS | LC_ALL=C sort -z | xargs -0 shasum -a 256 > SHA256SUMS
zip="../$name-v$1.zip"; [ ! -e "$zip" ] || { echo "$zip exists" >&2; exit 1; }
{ cut -c67- SHA256SUMS; echo SHA256SUMS; } | sed "s#^#$name/#" | (cd .. && zip -q -X "$name-v$1.zip" -@)
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
unzip -q "$zip" -d "$tmp"
(cd "$tmp/$name" && shasum -a 256 -c --status SHA256SUMS && sh scripts/verify.sh)
echo "$(wc -l < SHA256SUMS | tr -d ' ') files; the extracted copy matches its hashes and passes its checks"
shasum -a 256 "$zip"
