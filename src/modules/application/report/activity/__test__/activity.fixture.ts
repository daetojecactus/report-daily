import { toSourceKey } from 'src/common/utils/source-name.util';
import type { SourceActionKind } from 'src/modules/application/source/types/source.enums';
import {
  ItemState,
  SourceEventAction,
  SourceRefType,
  WorkItemType,
} from 'src/modules/application/source/types/source.enums';
import type {
  CleanEvent,
  CleanPushData,
  SourceFact,
} from 'src/modules/application/source/types/source.interface';
import type {
  GroupedIssue,
  GroupedMergeRequest,
  StandalonePush,
} from 'src/modules/application/source/types/source-day.interface';
import {
  Priority,
  TaskFlag,
  TaskKind,
  TraitDimension,
  WorkflowState,
} from 'src/modules/application/trait/types/trait.enums';
import type {
  TraitIndex,
  TraitPair,
  TraitValue,
} from 'src/modules/application/trait/types/trait.interface';
import type { TraitRepository } from 'src/modules/application/trait/trait.repository';
import { TraitService } from 'src/modules/application/trait/trait.service';
import type { TraitNameService } from 'src/modules/application/trait/trait-name/trait-name.service';
import { JobRole } from 'src/modules/application/user/types/user.enums';
import { ActivityCodeDetector } from '../detectors/activity-code.detector';
import { ActivityDiscussionDetector } from '../detectors/activity-discussion.detector';
import { ActivityEventDetector } from '../detectors/activity-event.detector';
import { ActivityLifecycleDetector } from '../detectors/activity-lifecycle.detector';
import { ActivityLinkDetector } from '../detectors/activity-link.detector';
import { ActivityPlanDetector } from '../detectors/activity-plan.detector';
import { ActivityRefDetector } from '../detectors/activity-ref.detector';
import { ActivityChains } from '../activity.chains';
import { ActivityDetectors } from '../detectors/activity.detectors';
import { ActivityEngagement } from '../activity.engagement';
import { ActivityAction } from '../types/activity.enums';
import type {
  ActivityCandidate,
  ActivityEmployee,
  ActivityLine,
} from '../types/activity.interface';
import { ActivityRules } from '../activity.rules';
import { ActivitySelector } from '../activity.selector';
import { ActivityService } from '../activity.service';
import { ActivitySignals } from '../activity.signals';
import { ActivitySummaries } from '../activity.summaries';

export const REPORT_DATE = '2026-08-02';

export const ME = 'dev.me';

export const OTHER = 'dev.other';

const MAPPINGS: [string, TraitDimension, TraitValue][] = [
  ['status::todo', TraitDimension.WORKFLOW_STATE, WorkflowState.PLANNED],
  ['status::sprint backlog', TraitDimension.WORKFLOW_STATE, WorkflowState.PLANNED],
  ['status::need information', TraitDimension.WORKFLOW_STATE, WorkflowState.NEEDS_INFO],
  ['status::doing', TraitDimension.WORKFLOW_STATE, WorkflowState.IN_PROGRESS],
  ['status::review', TraitDimension.WORKFLOW_STATE, WorkflowState.REVIEW],
  ['status::after review', TraitDimension.WORKFLOW_STATE, WorkflowState.CHANGES_REQUESTED],
  ['status::ready for qa', TraitDimension.WORKFLOW_STATE, WorkflowState.READY_FOR_QA],
  ['status::testing', TraitDimension.WORKFLOW_STATE, WorkflowState.TESTING],
  ['status::qa passed', TraitDimension.WORKFLOW_STATE, WorkflowState.QA_PASSED],
  ['status::hold', TraitDimension.WORKFLOW_STATE, WorkflowState.BLOCKED],
  ['In progress', TraitDimension.WORKFLOW_STATE, WorkflowState.IN_PROGRESS],
  ['Done', TraitDimension.WORKFLOW_STATE, WorkflowState.DONE],
  ['type::bug', TraitDimension.TASK_KIND, TaskKind.BUG],
  ['type::feature', TraitDimension.TASK_KIND, TaskKind.FEATURE],
  ['type::qa', TraitDimension.TASK_KIND, TaskKind.QA_INTERNAL],
  ['type::hotfix', TraitDimension.TASK_KIND, TaskKind.HOTFIX],
  ['type::maintenance', TraitDimension.TASK_KIND, TaskKind.MAINTENANCE],
  ['type::dependency', TraitDimension.TASK_KIND, TaskKind.DEPENDENCY],
  ['priority::critical', TraitDimension.PRIORITY, Priority.CRITICAL],
  ['priority::high', TraitDimension.PRIORITY, Priority.HIGH],
  ['priority::low', TraitDimension.PRIORITY, Priority.LOW],
  ['qa::returned', TraitDimension.FLAG, TaskFlag.RETURNED_FROM_QA],
  ['needs-rebase', TraitDimension.FLAG, TaskFlag.NEEDS_REBASE],
  ['type::ignore', TraitDimension.FLAG, TaskFlag.EXCLUDE_FROM_REPORT],
  ['test::e2e required', TraitDimension.FLAG, TaskFlag.E2E_REQUIRED],
  ['test::unit', TraitDimension.FLAG, TaskFlag.UNIT_TESTS_REQUIRED],
];

export function createIndex(ignored: string[] = []): TraitIndex {
  const pairs = new Map<string, TraitPair[]>();
  for (const [name, dimension, value] of MAPPINGS) {
    const values = pairs.get(toSourceKey(name)) ?? [];
    values.push({ dimension, value });
    pairs.set(toSourceKey(name), values);
  }
  return { pairs, ignored: new Set(ignored.map(toSourceKey)) };
}

export function at(hour: number, minute = 0, second = 0) {
  const time = [hour, minute, second].map((part) => String(part).padStart(2, '0')).join(':');
  return `${REPORT_DATE}T${time}.000Z`;
}

export function fact(
  kind: SourceActionKind,
  time: string,
  overrides: Partial<SourceFact> = {},
): SourceFact {
  return { kind, at: time, actor: ME, own: true, value: null, users: [], ...overrides };
}

export function otherFact(
  kind: SourceActionKind,
  time: string,
  overrides: Partial<SourceFact> = {},
): SourceFact {
  return fact(kind, time, { actor: OTHER, own: false, ...overrides });
}

export function refEvent(
  time: string,
  actionName: SourceEventAction,
  pushData: Partial<CleanPushData> = {},
): CleanEvent {
  return {
    id: 1,
    projectId: 1,
    actionName,
    targetType: null,
    targetTitle: null,
    createdAt: time,
    pushData: {
      commitCount: 0,
      action: 'pushed',
      refType: SourceRefType.BRANCH,
      ref: '12-login',
      refCount: null,
      commitTitle: null,
      commits: [],
      ...pushData,
    },
  };
}

export function pushEvent(time: string, titles: string[] = ['fix: the login']): CleanEvent {
  return refEvent(time, SourceEventAction.PUSHED_TO, {
    commitCount: titles.length,
    commitTitle: titles.at(-1) ?? null,
    commits: titles.map((title, index) => ({
      id: String(index),
      title,
      merge: false,
      copied: false,
    })),
  });
}

export function pushLine(overrides: Partial<StandalonePush> = {}): ActivityLine {
  return {
    issue: null,
    event: null,
    mergeRequests: [],
    pushes: [
      {
        projectId: 1,
        ref: '12-login',
        refType: SourceRefType.BRANCH,
        mainBranch: false,
        webUrl: null,
        events: [],
        ...overrides,
      },
    ],
  };
}

export function createMergeRequest(
  overrides: Partial<GroupedMergeRequest> = {},
): GroupedMergeRequest {
  return {
    projectId: 1,
    iid: 5,
    title: 'Merge request 5',
    state: ItemState.OPENED,
    mergedOnReportDate: false,
    draft: false,
    webUrl: 'https://gitlab.example.com/group/project-1/-/merge_requests/5',
    sourceBranch: '12-login',
    labels: [],
    createdAt: '2026-07-30T09:00:00.000Z',
    lastCommitAt: null,
    author: ME,
    assignees: [ME],
    reviewers: [],
    closesIssues: [],
    milestone: null,
    timeSpent: 0,
    startOfDay: {
      state: ItemState.OPENED,
      labels: [],
      assignees: [ME],
      status: null,
      milestone: null,
      reviewers: [],
      draft: false,
    },
    facts: [],
    events: [],
    notes: [],
    labelEvents: [],
    reviewThreads: { total: 0, unresolved: 0 },
    ...overrides,
  };
}

export function othersMergeRequest(
  overrides: Partial<GroupedMergeRequest> = {},
): GroupedMergeRequest {
  return createMergeRequest({ author: OTHER, assignees: [OTHER], ...overrides });
}

export function createIssue(overrides: Partial<GroupedIssue> = {}): GroupedIssue {
  return {
    projectId: 1,
    iid: 12,
    title: 'Issue 12',
    state: ItemState.OPENED,
    closedOnReportDate: false,
    webUrl: 'https://gitlab.example.com/group/project-1/-/issues/12',
    workItemType: WorkItemType.ISSUE,
    labels: [],
    createdAt: '2026-07-30T09:00:00.000Z',
    assignees: [ME],
    status: null,
    milestone: null,
    iteration: null,
    weight: null,
    timeSpent: 0,
    startOfDay: {
      state: ItemState.OPENED,
      labels: [],
      assignees: [ME],
      status: null,
      milestone: null,
      iteration: null,
      weight: null,
    },
    facts: [],
    events: [],
    notes: [],
    labelEvents: [],
    mergeRequests: [],
    pushes: [],
    ...overrides,
  };
}

export function createSignals() {
  return new ActivitySignals(
    new TraitService({} as TraitRepository, {} as TraitNameService),
    new ActivityEngagement(),
    new ActivityRules(),
  );
}

export function createService() {
  return new ActivityService(
    createSignals(),
    createDetectors(),
    new ActivityChains(),
    new ActivitySelector(),
    new ActivitySummaries(),
  );
}

export function createDetectors() {
  return new ActivityDetectors(
    new ActivityLifecycleDetector(),
    new ActivityCodeDetector(),
    new ActivityRefDetector(),
    new ActivityPlanDetector(),
    new ActivityLinkDetector(),
    new ActivityEventDetector(),
    new ActivityDiscussionDetector(),
  );
}

export function toSignals(line: ActivityLine, role = JobRole.DEVELOPER) {
  const employee: ActivityEmployee = { username: ME, role };
  return createSignals().build(line, employee, createIndex());
}

export function detect(line: ActivityLine, role = JobRole.DEVELOPER) {
  return createDetectors().detect(toSignals(line, role));
}

export function combine(line: ActivityLine, role = JobRole.DEVELOPER) {
  const signals = toSignals(line, role);
  return new ActivityChains().combine(signals, createDetectors().detect(signals));
}

export function choose(line: ActivityLine, role = JobRole.DEVELOPER) {
  const signals = toSignals(line, role);
  const candidates = new ActivityChains().combine(signals, createDetectors().detect(signals));
  return new ActivitySelector().select(signals, candidates);
}

export function issueLine(issue = createIssue()): ActivityLine {
  return { issue, mergeRequests: issue.mergeRequests, pushes: issue.pushes, event: null };
}

export function summarize(candidates: ActivityCandidate[]) {
  return candidates
    .filter((candidate) => candidate.action !== ActivityAction.STATE_ONLY)
    .map(({ action, weight, state, details }) => ({ action, weight, state, details }));
}
