#!/bin/sh
# Builds what the experiments run, from public upstream commits, into BUILD (default ./build).
# Usage: setup.sh [core|full]
#   core  Go oracles, frontend bundles, ablation variants, the real configurations
#   full  also three whole trees with their npm packages, for EXP-13, EXP-15 and EXP-17
# UPSTREAM may name a local clone. Nothing outside BUILD is written, apart from Go's and npm's caches.
# Steps whose output exists are skipped, so an interrupted run can be repeated.
set -eu
cd "$(dirname "$0")/.."
root=$PWD; B=${BUILD:-$root/build}; up=${UPSTREAM:-https://github.com/vllm-project/semantic-router.git}
export GOTOOLCHAIN=${GOTOOLCHAIN:-go1.25.14}
patches=$root/integration/patches
mkdir -p "$B/bin" "$B/bundles" "$B/src" "$B/fe" "$B/ab"
rev() { awk -v r="$1" '$1 == r { print $2 }' evidence/revisions.txt; }

[ -d "$B/sr.git" ] || {
  git init -q --bare "$B/sr.git"
  git -C "$B/sr.git" fetch -q --depth=1 "$up" $(cut -d' ' -f2 evidence/revisions.txt)
}
tree() { git -C "$B/sr.git" archive "$(rev "$1")" $3 | tar -x -C "$2"; } # REVISION DIRECTORY PATHS

oracle() { # NAME REVISION [PATCH TO REVERSE]: the revision's own Go package behind src/oracle
  [ ! -e "$B/bin/oracle-$1" ] || return 0
  mkdir -p "$B/src/$1"; tree "$2" "$B/src/$1" src/semantic-router
  [ -z "${3:-}" ] || patch -s -R -p1 -d "$B/src/$1" < "$patches/$3"
  mkdir -p "$B/src/$1/src/semantic-router/cmd/oracle"
  cp src/oracle/*.go "$B/src/$1/src/semantic-router/cmd/oracle/"
  (cd "$B/src/$1/src/semantic-router" && go build -trimpath -ldflags='-s -w' -o "$B/bin/oracle-$1" ./cmd/oracle)
  rm -rf "$B/src/$1"
}
for r in 73c381109 ce89e0929 main; do oracle $r $r; done
oracle main-noA main A-backend-9011.patch

# Packages: the lock file of upstream main. A first run needs the npm registry.
[ -e "$B/npm/node_modules" ] || {
  mkdir -p "$B/npm"
  for f in package.json package-lock.json; do git -C "$B/sr.git" show "$(rev main):dashboard/frontend/$f" > "$B/npm/$f"; done
  (cd "$B/npm" && npm ci --ignore-scripts --no-audit --no-fund && node node_modules/esbuild/install.js)
}
[ -e "$B/nm" ] || ln -s npm/node_modules "$B/nm"

sources="dashboard/frontend/src src/semantic-router/pkg/configschema"
bundle() { [ -e "$B/bundles/$2.mjs" ] || sh scripts/bundle.sh "$1" "$B/bundles/$2" "$B/npm/node_modules"; }
for r in $(cut -d' ' -f1 evidence/revisions.txt); do
  [ -d "$B/fe/$r" ] || { mkdir -p "$B/fe/$r"; tree $r "$B/fe/$r" "$sources"; }
  bundle "$B/fe/$r" "rev-$r"
done
# Ablation: upstream main holds C and D. Take away what a variant lacks, then add B in the form
# that #9178 had on the same base, so that only the named fixes differ.
variant() { # NAME PATCH...  (-PATCH is reversed)
  [ -d "$B/ab/$1" ] || {
    mkdir -p "$B/ab/$1"; tree main "$B/ab/$1" "$sources"; v=$1; shift
    for p in "$@"; do case $p in
      -*) patch -s -R -p1 -d "$B/ab/$v" < "$patches/${p#-}.patch" ;;
      *) patch -s -p1 -d "$B/ab/$v" < "$patches/$p.patch" ;;
    esac; done
    set -- "$v"
  }
  bundle "$B/ab/$1" "ab-$1"
}
variant CD
variant BCD B-builder-9178
variant C -D-serializer-10250
variant BC -D-serializer-10250 B-builder-9178-before-10250
variant D -C-scanner-9246
variant BD -C-scanner-9246 B-builder-9178
variant none -D-serializer-10250 -C-scanner-9246
variant B -D-serializer-10250 -C-scanner-9246 B-builder-9178-before-10250

[ -d "$B/real" ] || { # the configurations of EXP-12, checked against the recorded checksums
  mkdir -p "$B/real"
  cut -c67- datasets/real-world/files.sha256 | tr '\n' '\0' | xargs -0 git -C "$B/sr.git" archive "$(rev main)" -- | tar -x -C "$B/real"
}
(cd "$B/real" && shasum -a 256 -c --quiet "$root/datasets/real-world/files.sha256")

if [ "${1:-core}" = full ]; then
  for t in main int none; do # upstream main; main with B; main without C and D
    [ ! -d "$B/full/$t" ] || continue
    mkdir -p "$B/full/$t"; tree main "$B/full/$t" ":(exclude)*.mp4 :(exclude)*.pdf :(exclude)website/*.png :(exclude)website/*.jpg"
    case $t in
      # #9178's five files as they are at its reviewed head: main has not touched them since its base.
      int) tree 9f4cf1b89 "$B/full/$t" "$(git -C "$B/sr.git" diff --name-only "$(rev 30a3b21f6)" "$(rev 9f4cf1b89)" | tr '\n' ' ')" ;;
      none) for p in D-serializer-10250 C-scanner-9246; do patch -s -R -p1 -d "$B/full/$t" < "$patches/$p.patch"; done ;;
    esac
    mkdir -p "$B/full/$t/src/semantic-router/cmd/oracle"; cp src/oracle/*.go "$B/full/$t/src/semantic-router/cmd/oracle/"
    cp -Rc "$B/npm/node_modules" "$B/full/$t/dashboard/frontend/node_modules" 2>/dev/null || cp -R "$B/npm/node_modules" "$B/full/$t/dashboard/frontend/node_modules"
  done
  [ -e "$B/bin/dslserver" ] || (cd "$B/full/int/dashboard/backend" && go build -o "$B/bin/dslserver" ./testsupport/dslserver)
fi
echo "ready: $B"
