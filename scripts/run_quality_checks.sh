#!/usr/bin/env bash
# scripts/run_quality_checks.sh
# Code-quality report for the bingle_ux React Native app: prettier + eslint + tsc.
#
# Mirrors the Rust workspace's scripts/run_quality_checks.sh (rustfmt + clippy),
# but for this JS/TS codebase: prettier is the formatter, eslint is the linter,
# and tsc --noEmit is the type checker. Run from the repo root.
#
# The default is a *report*, not a gate: it summarises prettier drift, eslint
# problems (errors + warnings), and TypeScript errors, and exits 0. Turn on
# enforcement with --strict for use as a CI gate. In strict mode prettier must be
# clean, eslint must report zero errors, and tsc must report zero type errors;
# eslint warnings are reported but do not fail the gate unless you set
# ESLINT_MAX_WARNINGS (e.g. ESLINT_MAX_WARNINGS=0 once the warning backlog is
# cleared).
#
# Usage:
#   scripts/run_quality_checks.sh            # report: summary of prettier + eslint, exits 0
#   scripts/run_quality_checks.sh --detail   # report, but print full prettier + eslint output
#   scripts/run_quality_checks.sh --strict   # gate: prettier clean, eslint 0 errors; non-zero on any issue
#   scripts/run_quality_checks.sh fix        # auto-apply: prettier --write + eslint --fix
#
# Env toggles:
#   RUN_PRETTIER=0        skip the prettier step
#   RUN_ESLINT=0          skip the eslint step
#   RUN_TSC=0             skip the typescript (tsc --noEmit) step
#   ESLINT_MAX_WARNINGS=N in strict mode, fail if eslint reports more than N warnings

set -uo pipefail

GREEN='\033[0;32m'; RED='\033[0;31m'; YELLOW='\033[0;33m'; BOLD='\033[1m'; NC='\033[0m'

# Run from the repo root regardless of where the script is invoked from.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "${SCRIPT_DIR}/.." || exit 1

RUN_PRETTIER="${RUN_PRETTIER:-1}"
RUN_ESLINT="${RUN_ESLINT:-1}"
RUN_TSC="${RUN_TSC:-1}"
ESLINT_MAX_WARNINGS="${ESLINT_MAX_WARNINGS:-}"

# File set prettier checks/writes. eslint uses its own flat-config globs + ignores
# (eslint.config.js); prettier honours .prettierignore, which is kept in sync.
PRETTIER_GLOB='**/*.{ts,tsx,js,jsx,json}'

MODE="report"
DETAIL=0
case "${1:-}" in
  fix)              MODE="fix" ;;
  --strict|strict)  MODE="strict" ;;
  --detail|detail)  DETAIL=1 ;;
  ""|report|check)  ;;
  *) echo "unknown argument: $1"; echo "usage: $0 [--detail|--strict|fix]"; exit 2 ;;
esac

section() { echo -e "\n${BOLD}${YELLOW}== $1 ==${NC}"; }

# ------------------------------------------------------------------ fix mode
if [[ "${MODE}" == "fix" ]]; then
  # prettier --write and eslint --fix both rewrite source. Run prettier first,
  # then eslint --fix, then prettier again so the final pass owns formatting
  # (eslint's --fix can reflow code in ways prettier would restyle).
  section "prettier --write"
  npx prettier --write "${PRETTIER_GLOB}"

  section "eslint --fix"
  npx eslint . --fix

  section "prettier --write (final pass)"
  npx prettier --write "${PRETTIER_GLOB}"

  echo -e "\n${GREEN}Applied prettier + eslint --fix.${NC} Review 'git diff' before committing."
  echo -e "Note: eslint --fix cannot auto-fix every rule; run ${BOLD}$0 --detail${NC} for anything left."
  exit 0
fi

STRICT=0
[[ "${MODE}" == "strict" ]] && STRICT=1
fail=0

# ------------------------------------------------------------------ prettier
if [[ "${RUN_PRETTIER}" == "1" ]]; then
  section "prettier"
  prettier_log="$(mktemp)"
  npx prettier --check "${PRETTIER_GLOB}" >"${prettier_log}" 2>&1
  prettier_rc=$?
  # prettier prints one "[warn] <file>" line per file needing formatting, plus
  # summary lines like "[warn] Code style issues found..." / "[warn] Forgot to
  # run Prettier?". Count only the file lines (exclude the summary lines).
  drift_files="$(grep -E '^\[warn\] ' "${prettier_log}" \
    | grep -vE '^\[warn\] (Code style|Forgot)' || true)"
  drift="$(printf '%s' "${drift_files}" | grep -c . || true)"
  if [[ "${prettier_rc}" -eq 0 ]]; then
    echo -e "${GREEN}clean${NC}"
  elif [[ "${prettier_rc}" -eq 1 ]]; then
    # Exit 1 = formatting drift. Report the count, but never claim "0 files":
    # if the file lines couldn't be parsed, say so generically. Always list the
    # offending files so CI logs are actionable without --detail.
    if [[ "${drift}" -gt 0 ]]; then
      echo -e "${RED}${drift} file(s) need formatting${NC}  (fix with: $0 fix)"
    else
      echo -e "${RED}formatting drift detected${NC}  (fix with: $0 fix)"
    fi
    [[ -n "${drift_files}" ]] && printf '%s\n' "${drift_files}" | sed 's/^/    /'
    [[ "${DETAIL}" == "1" ]] && cat "${prettier_log}"
    [[ "${STRICT}" == "1" ]] && fail=1
  else
    # Exit >= 2 = prettier itself errored (bad config, parse failure, no matched
    # files). This is not formatting drift; surface the actual error.
    echo -e "${RED}prettier error (exit ${prettier_rc})${NC}"
    cat "${prettier_log}"
    [[ "${STRICT}" == "1" ]] && fail=1
  fi
  rm -f "${prettier_log}"
fi

# -------------------------------------------------------------------- eslint
if [[ "${RUN_ESLINT}" == "1" ]]; then
  section "eslint"
  eslint_log="$(mktemp)"
  eslint_args=(.)
  # In strict mode, cap warnings only if a cap is configured; otherwise strict
  # still fails on any eslint error (eslint's default non-zero exit on errors).
  if [[ "${STRICT}" == "1" && -n "${ESLINT_MAX_WARNINGS}" ]]; then
    eslint_args+=(--max-warnings "${ESLINT_MAX_WARNINGS}")
  fi
  npx eslint "${eslint_args[@]}" >"${eslint_log}" 2>&1
  eslint_rc=$?

  # The summary line looks like: "✖ 46 problems (36 errors, 10 warnings)".
  summary="$(grep -E '[0-9]+ problems? \(' "${eslint_log}" | tail -1)"
  errors="$(echo "${summary}" | grep -oE '[0-9]+ error' | grep -oE '[0-9]+')"
  warns="$(echo "${summary}"  | grep -oE '[0-9]+ warning' | grep -oE '[0-9]+')"
  errors="${errors:-0}"; warns="${warns:-0}"

  if [[ "${errors}" -gt 0 ]]; then
    echo -e "${RED}${errors} error(s), ${warns} warning(s)${NC}  (some auto-fixable: $0 fix)"
  elif [[ "${warns}" -gt 0 ]]; then
    echo -e "${YELLOW}${warns} warning(s), 0 errors${NC}  — top rules:"
    grep -oE '[a-z@/-]+$' "${eslint_log}" | grep -E '/|-' \
      | sort | uniq -c | sort -rn | head -12 | sed 's/^/    /'
  else
    echo -e "${GREEN}clean${NC}"
  fi

  [[ "${DETAIL}" == "1" ]] && { echo; cat "${eslint_log}"; }
  # In strict mode eslint's own exit code decides pass/fail: non-zero on any
  # error, or on exceeding --max-warnings when ESLINT_MAX_WARNINGS is set.
  [[ "${STRICT}" == "1" && "${eslint_rc}" -ne 0 ]] && fail=1
  rm -f "${eslint_log}"
fi

# ---------------------------------------------------------------- typescript
if [[ "${RUN_TSC}" == "1" ]]; then
  section "typescript"
  tsc_log="$(mktemp)"
  npx tsc --noEmit >"${tsc_log}" 2>&1
  tsc_rc=$?
  # tsc prints one "path(line,col): error TSxxxx: ..." line per error.
  tsc_errors="$(grep -cE ': error TS' "${tsc_log}" || true)"
  if [[ "${tsc_rc}" -eq 0 ]]; then
    echo -e "${GREEN}clean${NC}"
  else
    echo -e "${RED}${tsc_errors} type error(s)${NC}"
    # Always list the errors so CI logs are actionable without --detail.
    grep -E ': error TS' "${tsc_log}" | sed 's/^/    /'
    [[ "${DETAIL}" == "1" ]] && { echo; cat "${tsc_log}"; }
    [[ "${STRICT}" == "1" ]] && fail=1
  fi
  rm -f "${tsc_log}"
fi

# ------------------------------------------------------------------ summary
echo
if [[ "${STRICT}" == "1" ]]; then
  if [[ "${fail}" == "0" ]]; then
    echo -e "${GREEN}OK: strict quality gate passed.${NC}"
  else
    echo -e "${RED}FAIL: strict quality gate reported issues (see above).${NC}"
  fi
  exit "${fail}"
fi

echo -e "${BOLD}Report only${NC} (exit 0). Use ${BOLD}--strict${NC} to enforce as a CI gate, ${BOLD}fix${NC} to auto-apply, ${BOLD}--detail${NC} for full output."
exit 0
