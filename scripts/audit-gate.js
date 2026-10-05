#!/usr/bin/env node
/**
 * npm audit gate with a small, documented allowlist.
 *
 * `npm audit --audit-level=high` fails on every high/critical advisory,
 * including a few that (a) come from the build-time toolchain (metro / babel),
 * not the shipped app runtime, and (b) have no non-major fix available today
 * (bumping would mean a metro-breaking major bump of image-size / js-yaml).
 *
 * This gate fails the build on any high/critical advisory that is NOT in the
 * allowlist below, so genuinely new/actionable advisories still block PRs. Each
 * allowlisted entry is build-time-only with no safe fix and is tracked in
 * binglefoundation/bingle_ux_rn#54 — revisit (and prune) after a React Native
 * upgrade. The gate warns about any allowlist entry that is no longer present,
 * so a future upgrade surfaces stale entries to remove.
 *
 * Keyed by the stable GHSA id (from the advisory URL).
 */
'use strict';

const { execFileSync } = require('child_process');

// GHSA id -> justification. See binglefoundation/bingle_ux_rn#54.
const ALLOWLIST = {
  'GHSA-w3rx-r6r6-pgpr':
    'image-size ICNS parser infinite-loop DoS; via metro asset scanning (build-time only). Range "*" — only a major bump "fixes" it, which breaks metro. Tracked in #54.',
  'GHSA-5p2g-fcmc-qvqq':
    'image-size DoS (same package/build-time path as GHSA-w3rx-r6r6-pgpr). Tracked in #54.',
  'GHSA-vfj7-8cjw-p6xm':
    'braces stack-exhaustion DoS on deeply nested patterns; via micromatch in metro-file-map and the React Native CLI (build-time only). No fixed release: 3.0.3 is the latest and is affected. Tracked in #54 and #60.',
};

const BLOCKING = new Set(['high', 'critical']);

function ghsaFromUrl(url) {
  if (typeof url !== 'string') {
    return null;
  }
  const match = url.match(/GHSA-[0-9a-z-]+/i);
  return match ? match[0] : null;
}

function runAudit() {
  try {
    // npm audit exits non-zero when advisories exist; capture stdout regardless.
    return execFileSync('npm', ['audit', '--json'], {
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
    });
  } catch (e) {
    if (e.stdout) {
      return e.stdout;
    }
    throw e;
  }
}

function main() {
  const report = JSON.parse(runAudit());
  const vulns = report.vulnerabilities || {};

  // Collect the distinct blocking advisories (dedupe by GHSA).
  const advisories = new Map();
  for (const name of Object.keys(vulns)) {
    for (const via of vulns[name].via || []) {
      if (via && typeof via === 'object' && BLOCKING.has(via.severity)) {
        const ghsa = ghsaFromUrl(via.url);
        if (ghsa && !advisories.has(ghsa)) {
          advisories.set(ghsa, {
            ghsa,
            severity: via.severity,
            package: via.name,
            title: via.title,
            url: via.url,
          });
        }
      }
    }
  }

  const blocked = [];
  const allowed = [];
  for (const adv of advisories.values()) {
    (ALLOWLIST[adv.ghsa] ? allowed : blocked).push(adv);
  }

  // Surface exactly what was tolerated — never a silent pass.
  if (allowed.length) {
    console.log(
      `Allowlisted ${allowed.length} high/critical advisory(ies) (see scripts/audit-gate.js / #54):`,
    );
    for (const adv of allowed) {
      console.log(
        `  - ${adv.ghsa} [${adv.severity}] ${adv.package}: ${adv.title}`,
      );
    }
  }

  // Flag allowlist entries that no longer match anything, so a React Native
  // upgrade that drops the vulnerable dep prompts us to prune the allowlist (#54).
  const stale = Object.keys(ALLOWLIST).filter(ghsa => !advisories.has(ghsa));
  if (stale.length) {
    console.log('');
    console.log(
      'WARNING: stale allowlist entry(ies) no longer present in the tree — remove from scripts/audit-gate.js (#54):',
    );
    for (const ghsa of stale) {
      console.log(`  - ${ghsa}`);
    }
  }

  if (blocked.length) {
    console.error('');
    console.error(
      `FAIL: ${blocked.length} high/critical advisory(ies) are not allowlisted:`,
    );
    for (const adv of blocked) {
      console.error(
        `  - ${adv.ghsa} [${adv.severity}] ${adv.package}: ${adv.title}`,
      );
      console.error(`    ${adv.url}`);
    }
    console.error('');
    console.error(
      'Fix the advisory (npm audit fix / bump the dep). If it is genuinely unfixable and build-time-only, add it to the allowlist in scripts/audit-gate.js with a justification and reference #54.',
    );
    process.exit(1);
  }

  console.log('');
  console.log('OK: no un-allowlisted high/critical advisories.');
}

main();
