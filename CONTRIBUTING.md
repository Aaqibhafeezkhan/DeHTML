# Contributing to DeHTML

Thanks for considering a contribution. DeHTML is a browser-based toolkit for working with HTML, including stripping tags, encoding and decoding entities, comparing text, formatting, minifying, and previewing markup.

## Get started

You will need Node.js and npm.

```bash
git clone https://github.com/Aaqibhafeezkhan/DeHTML.git
cd DeHTML
npm ci
npm run dev
```

## Before opening a pull request

Run the checks relevant to your change:

```bash
npm run lint
npm test
npm run build
```

If you change test coverage, you can also run `npm run test:coverage`.

## Find and claim work

Start with currently open, unassigned tasks:

- [Good first issues](https://github.com/Aaqibhafeezkhan/DeHTML/issues?q=is%3Aissue+is%3Aopen+no%3Aassignee+label%3A%22good+first+issue%22) are small, clearly scoped starting points.
- [Up-for-grabs issues](https://github.com/Aaqibhafeezkhan/DeHTML/issues?q=is%3Aissue+is%3Aopen+no%3Aassignee+label%3Aup-for-grabs) are open for contributors; read each issue for expected complexity.
- [Help-wanted issues](https://github.com/Aaqibhafeezkhan/DeHTML/issues?q=is%3Aissue+is%3Aopen+no%3Aassignee+label%3A%22help+wanted%22) are areas where maintainers are explicitly inviting help.

Before you begin, comment on the issue with a short note about the approach you plan to take. Check that it is not assigned and that no active pull request already covers it. For a substantial change, wait for maintainer feedback on scope before investing heavily. If the issue is no longer available, choose another rather than duplicating work.

Keep one issue per pull request. Link the issue in the pull request description (for example, `Closes #123`) so the work and discussion stay connected.

For a new idea, open a feature request and describe the problem it solves.

## Pull request guidelines

- Keep each pull request focused on one issue or one closely related change.
- Prefer small, reviewable changes over unrelated refactoring.
- Add or update tests when behavior changes.
- Update documentation when usage or behavior changes.
- Link the related issue in the pull request description.
- Explain the user-visible change and the checks you ran.
- Be respectful and constructive in review discussions.

## Code style

Follow the existing patterns in the codebase and the ESLint configuration. Avoid unrelated formatting changes.

## Reporting a bug

Use the bug report issue form and include steps to reproduce, expected behavior, actual behavior, and relevant browser or environment details. Please remove secrets and private data from examples.

## License

By submitting a contribution, you agree that it may be distributed under the repository's MIT License.
