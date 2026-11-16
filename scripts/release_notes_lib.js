#!/usr/bin/env node
// Release notes files (issue #175): release_notes/<version>.md holds a
// "What's New" section for the App Store version and a "What to Test" section
// for TestFlight. scripts/release_notes.sh drafts them and scripts/asc_notes.js
// sets them in App Store Connect; both read them through this module.
//
// Usage (checks a file's structure and lengths):
//   node scripts/release_notes_lib.js check release_notes/<version>.md

const fs = require('fs');
const path = require('path');

// App Store Connect's limit for both whatsNew fields.
const MAX_CHARS = 4000;

const SECTIONS = {
  whatsNew: "What's New",
  whatToTest: 'What to Test',
};

const notesPath = (root, version) =>
  path.join(root, 'release_notes', `${version}.md`);

// Splits the file on its "## " headings. Text before the first heading (the
// "# <version>" title) is ignored.
const parseNotes = text => {
  const sections = {};
  let current = null;
  for (const line of text.split('\n')) {
    const heading = line.match(/^##\s+(.*?)\s*$/);
    if (heading) {
      current = heading[1];
      sections[current] = [];
    } else if (current) {
      sections[current].push(line);
    }
  }
  const notes = {};
  for (const [key, title] of Object.entries(SECTIONS)) {
    if (!sections[title]) {
      throw new Error(`no "## ${title}" section`);
    }
    notes[key] = sections[title].join('\n').trim();
  }
  return notes;
};

const validateNotes = notes => {
  const errors = [];
  for (const [key, title] of Object.entries(SECTIONS)) {
    const text = notes[key] || '';
    if (!text) {
      errors.push(`"${title}" is empty`);
    } else if (text.length > MAX_CHARS) {
      errors.push(
        `"${title}" is ${text.length} characters; App Store Connect takes ${MAX_CHARS}`,
      );
    }
  }
  return errors;
};

// The TestFlight build name doesn't show the network, so a TestNet build says
// so first (TESTFLIGHT_TESTING.md).
const whatToTestText = (notes, { testnet = false } = {}) =>
  testnet ? `TestNet build.\n\n${notes.whatToTest}` : notes.whatToTest;

const readNotes = file => parseNotes(fs.readFileSync(file, 'utf8'));

module.exports = {
  MAX_CHARS,
  notesPath,
  parseNotes,
  validateNotes,
  whatToTestText,
  readNotes,
};

if (require.main === module) {
  const [command, file] = process.argv.slice(2);
  if (command !== 'check' || !file) {
    console.error('Usage: node scripts/release_notes_lib.js check <file>');
    process.exit(2);
  }
  let errors;
  try {
    errors = validateNotes(readNotes(file));
  } catch (e) {
    errors = [e.message];
  }
  if (errors.length) {
    for (const e of errors) console.error(`${file}: ${e}`);
    process.exit(1);
  }
}
