# Changelog

## [1.3.2](https://github.com/daetojecactus/report-daily/compare/v1.3.1...v1.3.2) (2026-12-24)


### Bug Fixes

* **deps:** update the dependencies to their newest versions older than 14 days ([fe2c58d](https://github.com/daetojecactus/report-daily/commit/fe2c58da84b12e30033c4316c7ce66047b3d55c4))
* **docker:** run on Node.js 26.15.1, which fixes a critical flaw in V8 ([fe2c58d](https://github.com/daetojecactus/report-daily/commit/fe2c58da84b12e30033c4316c7ce66047b3d55c4))
* **docker:** take the CA certificate of a company GitLab from certs/ in an image built from the sources ([fe2c58d](https://github.com/daetojecactus/report-daily/commit/fe2c58da84b12e30033c4316c7ce66047b3d55c4))
* **docker:** take the security fixes of the Alpine packages when the image is built ([fe2c58d](https://github.com/daetojecactus/report-daily/commit/fe2c58da84b12e30033c4316c7ce66047b3d55c4))

## [1.3.1](https://github.com/daetojecactus/report-daily/compare/v1.3.0...v1.3.1) (2026-12-03)


### Bug Fixes

* **template:** keep links in a template sent from Telegram Desktop ([#258](https://github.com/daetojecactus/report-daily/issues/258)) ([53e307e](https://github.com/daetojecactus/report-daily/commit/53e307e4ce173927d1b814b802acbd69bb72f4c7))

## [1.3.0](https://github.com/daetojecactus/report-daily/compare/v1.2.0...v1.3.0) (2026-12-01)


### Features

* **report:** report comments on wiki pages, designs, created projects and linked merge requests ([da961bb](https://github.com/daetojecactus/report-daily/commit/da961bb5be9bc27bd6af09228985351d05d16321))
* **report:** sum up label changes of three or more tasks of a project ([da961bb](https://github.com/daetojecactus/report-daily/commit/da961bb5be9bc27bd6af09228985351d05d16321))
* **template:** link the lines of pushes, wiki pages, milestones and projects ([da961bb](https://github.com/daetojecactus/report-daily/commit/da961bb5be9bc27bd6af09228985351d05d16321))


### Bug Fixes

* **gitlab:** keep a push out of a merge request merged or closed before the day ([da961bb](https://github.com/daetojecactus/report-daily/commit/da961bb5be9bc27bd6af09228985351d05d16321))
* **report:** read a merge as a colleague's work when the employee is only the assignee of the merge request ([da961bb](https://github.com/daetojecactus/report-daily/commit/da961bb5be9bc27bd6af09228985351d05d16321))
* **report:** read the same commits pushed to another branch as a branch update ([da961bb](https://github.com/daetojecactus/report-daily/commit/da961bb5be9bc27bd6af09228985351d05d16321))
* **report:** say that tests were written only when every new commit of the day is about tests ([da961bb](https://github.com/daetojecactus/report-daily/commit/da961bb5be9bc27bd6af09228985351d05d16321))
* **report:** sum up dependency work across projects in one line ([da961bb](https://github.com/daetojecactus/report-daily/commit/da961bb5be9bc27bd6af09228985351d05d16321))

## [1.2.0](https://github.com/daetojecactus/report-daily/compare/v1.1.1...v1.2.0) (2026-11-22)


### Features

* **report:** report a branch only brought up to date with the main branch as its own line ([20d06dd](https://github.com/daetojecactus/report-daily/commit/20d06dd5d3d9de9c446547178b28fcf4577e4cfe))
* **report:** word description edits, assignments and priority changes by what was done ([20d06dd](https://github.com/daetojecactus/report-daily/commit/20d06dd5d3d9de9c446547178b28fcf4577e4cfe))


### Bug Fixes

* **report:** leave the main branch's commits out of a rebased branch ([20d06dd](https://github.com/daetojecactus/report-daily/commit/20d06dd5d3d9de9c446547178b28fcf4577e4cfe))

## [1.1.1](https://github.com/daetojecactus/report-daily/compare/v1.1.0...v1.1.1) (2026-11-18)


### Bug Fixes

* **report:** count only the branch's own commits when a push merges a… ([#247](https://github.com/daetojecactus/report-daily/issues/247)) ([876cda6](https://github.com/daetojecactus/report-daily/commit/876cda69b051ae7330379585c810be4d4958e652))

## [1.1.0](https://github.com/daetojecactus/report-daily/compare/v1.0.0...v1.1.0) (2026-11-18)


### Features

* **bot:** bind another channel switched off until the employee turns… ([#244](https://github.com/daetojecactus/report-daily/issues/244)) ([4dbb51f](https://github.com/daetojecactus/report-daily/commit/4dbb51fe1f0f83a0b2d3499268a07e3196d4a72e))

## [1.0.0](https://github.com/daetojecactus/report-daily/compare/v1.0.0-beta.1...v1.0.0) (2026-11-17)


### Features

* **bot:** give the Telegram screens overviews, sections and confirmations ([e04cdfa](https://github.com/daetojecactus/report-daily/commit/e04cdfa6502fdb244313307eaa75f612f609503d))
* **bot:** stay silent on a command above the access level ([e04cdfa](https://github.com/daetojecactus/report-daily/commit/e04cdfa6502fdb244313307eaa75f612f609503d))
* **report:** sum up deleted branches of any names in several projects ([e04cdfa](https://github.com/daetojecactus/report-daily/commit/e04cdfa6502fdb244313307eaa75f612f609503d))
* **report:** sum up the same line of tasks in several projects ([e04cdfa](https://github.com/daetojecactus/report-daily/commit/e04cdfa6502fdb244313307eaa75f612f609503d))
* **slack:** draw screen titles as headers and colour the confirming buttons ([e04cdfa](https://github.com/daetojecactus/report-daily/commit/e04cdfa6502fdb244313307eaa75f612f609503d))


### Bug Fixes

* **ai:** calibrate the prompt for line length, bug wording and colleague names ([e04cdfa](https://github.com/daetojecactus/report-daily/commit/e04cdfa6502fdb244313307eaa75f612f609503d))
* **ai:** clean links, mentions, emails and tokens out of comment excerpts ([e04cdfa](https://github.com/daetojecactus/report-daily/commit/e04cdfa6502fdb244313307eaa75f612f609503d))
* **ai:** keep the state note of a task after the AI text ([e04cdfa](https://github.com/daetojecactus/report-daily/commit/e04cdfa6502fdb244313307eaa75f612f609503d))
* **llm:** log the tokens of a failed AI request ([e04cdfa](https://github.com/daetojecactus/report-daily/commit/e04cdfa6502fdb244313307eaa75f612f609503d))
* **report:** draw a saved report again with the current template ([e04cdfa](https://github.com/daetojecactus/report-daily/commit/e04cdfa6502fdb244313307eaa75f612f609503d))
* **report:** reword two English phrases of the report ([e04cdfa](https://github.com/daetojecactus/report-daily/commit/e04cdfa6502fdb244313307eaa75f612f609503d))
* **slack:** drop the unused im:write scope from the manifest ([e04cdfa](https://github.com/daetojecactus/report-daily/commit/e04cdfa6502fdb244313307eaa75f612f609503d))
* **template:** limit the output of a template to 20,000 characters ([e04cdfa](https://github.com/daetojecactus/report-daily/commit/e04cdfa6502fdb244313307eaa75f612f609503d))


### Miscellaneous Chores

* **release:** prepare the first stable release ([e04cdfa](https://github.com/daetojecactus/report-daily/commit/e04cdfa6502fdb244313307eaa75f612f609503d))

## [1.0.0-beta.1](https://github.com/daetojecactus/report-daily/releases/tag/v1.0.0-beta.1) (2026-11-17)


### Features

* **llm:** support the Claude API through the official Anthropic SDK ([#236](https://github.com/daetojecactus/report-daily/issues/236)) ([d738fe1](https://github.com/daetojecactus/report-daily/commit/d738fe10c4d811dbb2606a3f3f9d3f8d81b00421))
