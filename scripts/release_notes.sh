#!/usr/bin/env bash
set -euo pipefail
#
# Draft release_notes/<version>.md with a Claude session (issue bingle_ux_rn#175).
#
# The file has a "What's New" section for the App Store version and a "What to
# Test" section for TestFlight (see scripts/release_notes_lib.js). This script
# gathers what changed since the version testers last had, asks a non-interactive
# Claude session (`claude -p`, no tools) to write the notes, checks the result
# and writes the file. Review and edit the draft, then merge it by PR like any
# other change; scripts/asc_notes.js sets it in App Store Connect after upload.
#
# What changed:
#   - this repo's pull requests merged since the commit that bumped package.json
#     to --since, up to --to;
#   - the bingle_rust commits between the v<since> and v<version> tags (the app
#     version is the react-native-bingle-jsi version).
#
# In bingle_ux_device, whose history was rewritten from bingle_ux_rn, merges from
# before publication read "Merge pull request bingle_ux_rn#N". This script only
# gathers "Merge pull request #N", so it lists pull requests merged in the new
# repository, from its first release on. For that first release, pass --since
# with the last version released from bingle_ux_rn.
#
# Usage:
#   bash scripts/release_notes.sh [<version>] [--since <version>] [--to <ref>]
#                                 [--force] [--gather-only]
#                                 [--notes-dir <directory>]
#                                 --flavour <flavour>
#
#   <version>      default: package.json "version"
#   --since        the version testers last had; default: the version before
#                  <version> in package.json's history
#   --to           default: HEAD
#   --notes-dir    where the notes file goes (bingle_ux_rn#228); default: release_notes/
#   --flavour      the app the notes are for, whose name is in its flavour.json: a
#                  name under flavours/, or a directory's path, which contains a
#                  "/" (not needed with --gather-only)
#   --force        overwrite an existing notes file
#   --gather-only  write the gathered changes to tmp/ and stop, without Claude
#
# Needs git, gh (signed in) and claude on the PATH.

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
RUST_REPO="binglefoundation/bingle_rust"

VERSION=""
SINCE=""
TO="HEAD"
FORCE=false
GATHER_ONLY=false
FLAVOUR=""
NOTES_DIR="$PROJECT_DIR/release_notes"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --since) shift; SINCE="${1:-}" ;;
    --since=*) SINCE="${1#*=}" ;;
    --to) shift; TO="${1:-}" ;;
    --to=*) TO="${1#*=}" ;;
    --notes-dir) shift; NOTES_DIR="${1:-}" ;;
    --notes-dir=*) NOTES_DIR="${1#*=}" ;;
    --flavour) shift; FLAVOUR="${1:-}" ;;
    --flavour=*) FLAVOUR="${1#*=}" ;;
    --force) FORCE=true ;;
    --gather-only) GATHER_ONLY=true ;;
    -h|--help) sed -n '3,36p' "$0"; exit 0 ;;
    -*) echo "Error: unknown argument $1" >&2; exit 2 ;;
    *)
      if [[ -n "$VERSION" ]]; then
        echo "Error: more than one version given ($VERSION, $1)." >&2
        exit 2
      fi
      VERSION="$1"
      ;;
  esac
  shift
done

if [[ -z "$NOTES_DIR" ]]; then
  echo "Error: --notes-dir needs a directory." >&2
  exit 2
fi
# Relative to where the script was run, not to the project.
[[ "$NOTES_DIR" == /* ]] || NOTES_DIR="$PWD/$NOTES_DIR"
# So is the flavour's directory.
APP_NAME=""
if [[ -n "$FLAVOUR" ]]; then
  source "$SCRIPT_DIR/select_network.sh"
  FLAVOUR_DIR="$(flavour_dir "$PROJECT_DIR" "$FLAVOUR")"
  # A flavour that extends another may take its name from it.
  APP_NAME="$(node -e '
    const [files, dir, flavoursDir] = process.argv.slice(1);
    const { app_name: name } = require(files).loadFlavour(dir, flavoursDir).flavour;
    if (typeof name !== "string" || name.trim() === "") process.exit(1);
    console.log(name.trim());
  ' "$SCRIPT_DIR/flavour_files.js" "$FLAVOUR_DIR" "$PROJECT_DIR/flavours" 2>/dev/null)" || {
    echo "Error: no app_name in $FLAVOUR_DIR/flavour.json." >&2
    exit 2
  }
fi
cd "$PROJECT_DIR"

if [[ -z "$VERSION" ]]; then
  VERSION="$(node -p 'require("./package.json").version')"
fi
for v in "$VERSION" "$SINCE"; do
  if [[ -n "$v" && ! "$v" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    echo "Error: $v isn't a version (expected e.g. 0.3.33)." >&2
    exit 2
  fi
done

NOTES_FILE="$NOTES_DIR/$VERSION.md"
if [[ -f "$NOTES_FILE" ]] && ! $FORCE && ! $GATHER_ONLY; then
  echo "Error: $NOTES_FILE already exists; pass --force to draft it again." >&2
  exit 1
fi

if [[ -z "$APP_NAME" ]] && ! $GATHER_ONLY; then
  echo "Error: --flavour is needed: the notes name its app." >&2
  exit 2
fi

# The oldest commit whose package.json has this version: the one that bumped it.
bump_commit() {
  git log "$TO" --format=%H -S"\"version\": \"$1\"" -- package.json | tail -1
}

if [[ -z "$SINCE" ]]; then
  VERSION_BUMP="$(bump_commit "$VERSION")"
  if [[ -z "$VERSION_BUMP" ]]; then
    echo "Error: no commit in $TO sets package.json to $VERSION; pass --since." >&2
    exit 1
  fi
  SINCE="$(git show "$VERSION_BUMP^:package.json" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).version))')"
fi
SINCE_BUMP="$(bump_commit "$SINCE")"
if [[ -z "$SINCE_BUMP" ]]; then
  echo "Error: no commit in $TO sets package.json to $SINCE." >&2
  exit 1
fi
# The bump usually lands inside a PR, so start after the merge that brought it
# into $TO: that PR shipped in $SINCE.
SINCE_MERGE="$(git rev-list --first-parent --ancestry-path "$SINCE_BUMP..$TO" | tail -1)"
SINCE_MERGE="${SINCE_MERGE:-$SINCE_BUMP}"

mkdir -p tmp
CHANGES="tmp/release_notes_$VERSION.changes.md"
echo "Gathering changes from $SINCE to $VERSION..."

{
  echo "### App pull requests"
  prs="$(git log --first-parent --format=%s "$SINCE_MERGE..$TO" | sed -n 's/^Merge pull request #\([0-9][0-9]*\) .*/\1/p')"
  if [[ -z "$prs" ]]; then
    echo ""
    echo "(none)"
  fi
  for n in $prs; do
    echo ""
    # The body up to the attribution line, cut short so one long PR can't
    # crowd out the rest.
    gh pr view "$n" --json title,body --jq '"#### \(.title)\n\n\(.body | split("🤖")[0] | .[0:1500])"'
  done
  echo ""
  echo "### Native library commits"
  echo ""
  gh api "repos/$RUST_REPO/compare/v$SINCE...v$VERSION" --jq '.commits[].commit.message | split("\n")[0] | select(startswith("Merge ") | not) | "- \(.)"'
} > "$CHANGES"

echo "Wrote $CHANGES."
if $GATHER_ONLY; then
  exit 0
fi

PROMPT="tmp/release_notes_$VERSION.prompt.md"
DRAFT="tmp/release_notes_$VERSION.draft.md"
APP_NAME="$APP_NAME" VERSION="$VERSION" SINCE="$SINCE" node -e '
  const fs = require("fs");
  const [template, changes, out] = process.argv.slice(1);
  const text = fs.readFileSync(template, "utf8")
    .replaceAll("{{APP_NAME}}", () => process.env.APP_NAME)
    .replaceAll("{{VERSION}}", process.env.VERSION)
    .replaceAll("{{SINCE}}", process.env.SINCE)
    .replace("{{CHANGES}}", () => fs.readFileSync(changes, "utf8"));
  fs.writeFileSync(out, text);
' "$SCRIPT_DIR/release_notes_prompt.md" "$CHANGES" "$PROMPT"

# Run from an empty directory, with no tools, so the session sees only the
# prompt: not this repo's CLAUDE.md, memory or files.
SESSION_DIR="$(mktemp -d "$PROJECT_DIR/tmp/release_notes_session.XXXXXX")"
echo "Drafting with Claude..."
(cd "$SESSION_DIR" && claude -p --tools "" --strict-mcp-config --no-session-persistence) < "$PROMPT" > "$DRAFT"
rmdir "$SESSION_DIR"

if ! node "$SCRIPT_DIR/release_notes_lib.js" check "$DRAFT"; then
  echo "Error: the draft doesn't have the expected sections or lengths; it is at $DRAFT." >&2
  exit 1
fi

mkdir -p "$NOTES_DIR"
cp "$DRAFT" "$NOTES_FILE"
echo "Wrote $NOTES_FILE. Review and edit it, then commit it by PR."
