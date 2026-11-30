You are writing the release notes for version {{VERSION}} of {{APP_NAME}}, an iOS messaging app. Testers last had version {{SINCE}}. Below are the changes since then: the app's merged pull requests, and the commits in its native messaging library.

Write a Markdown file in exactly this shape, and output only the file, with no preamble and no code fence:

# {{APP_NAME}} {{VERSION}}

## What's New

(For App Store users.)

## What to Test

(For TestFlight testers.)

Guidance for What's New:

- Write a few short bullets in plain language, for people who use the app, not developers.
- Group related changes. Lead with what a user notices.
- Keep it under 1,500 characters.

Guidance for What to Test:

- Write short bullets, each naming something to try and what should happen.
- Cover each change a tester can see or check on a phone.
- Keep it under 2,500 characters.

Include every app pull request that changes what a user or tester sees, however small, in both sections. Each native library change a user would notice goes in too, in user terms.

Leave out:

- Changes to the command-line tool, CI, the release or deploy pipeline, relays, Docker, lints, tests, docs, and App Store paperwork.
- Anything a user or tester can't notice.

Wording:

- Describe fixes plainly as what now works. For security fixes, say what the change does, for example "checks that a contact's connection key matches their id". Never say how the old behaviour could be attacked or misused.
- Don't name issue or pull request numbers, repositories, people, handles, or addresses.
- Don't use Title Case in bullets, and expand an acronym the first time you use it.

The changes:

{{CHANGES}}
