import { TaskKind } from 'src/modules/application/trait/types/trait.enums';

export const ACTIVITY_CONVENTIONAL_PATTERN =
  /^(?:(?:draft|wip):\s*|\[(?:draft|wip)\]\s*)*([a-z]+)(?:\(([^)]*)\))?!?:\s/i;

export const ACTIVITY_CONVENTIONAL_DEPENDENCY_SCOPE = /^deps(?:-dev)?$/i;

export const ACTIVITY_CONVENTIONAL_KINDS = new Map<string, TaskKind>([
  ['feat', TaskKind.FEATURE],
  ['fix', TaskKind.BUG],
  ['docs', TaskKind.DOCUMENTATION],
  ['test', TaskKind.TEST_AUTOMATION],
  ['refactor', TaskKind.MAINTENANCE],
]);

export const ACTIVITY_CONVENTIONAL_SUPPORTING_KINDS = new Set<TaskKind>([
  TaskKind.TEST_AUTOMATION,
  TaskKind.DOCUMENTATION,
]);

export const ACTIVITY_TEST_COMMIT_PATTERN =
  /(?<![\p{L}\p{N}_])(?:tests|autotests?|e2e|specs|test[\s-]?cases?|(?:unit|integration|api|ui|smoke|regression|load)[\s-]tests?|cypress|playwright|selenium|тест(?:ы|ов|ам|ами|ах|а|у|ом|е)?|автотест\p{L}*|юнит-тест\p{L}*|тест-кейс\p{L}*)(?![\p{L}\p{N}_-])/iu;

export const ACTIVITY_TEST_SCOPE_PATTERN =
  /^(?:tests?|e2e|specs?|autotests?|cypress|playwright|selenium)$/i;

export const ACTIVITY_VERSION_TAG_PATTERN = /\d+\.\d+|(?:^|[^a-z])v\d+/i;

export const ACTIVITY_DEPENDENCY_BRANCH_PATTERN = /^(?:renovate|dependabot)[/-]/i;
