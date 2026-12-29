#!/bin/sh
# bundle.sh TREE OUT NODE_MODULES: one ES module, OUT.mjs, with the tree's own mutation, form and rule code.
t=$1/dashboard/frontend/src
for m in mutations=lib/dslMutations route=pages/editor/editorRoute rules=pages/editor/editorRules scope=pages/builderPageRoutingScopeSupport block=lib/dslRouteBlock; do
  printf 'export * as %s from "%s/%s"\n' "${m%%=*}" "$t" "${m#*=}"
done > "$2.entry.ts"
NODE_PATH=$3 "$3/.bin/esbuild" "$2.entry.ts" --bundle --format=esm --platform=node --log-level=error "--alias:@=$t" "--outfile=$2.mjs" \
  --external:react --external:react-dom --external:framer-motion --external:lucide-react
