import { describe, expect, it } from 'vitest';
import { SOURCE_CLOSED_BY_MERGE_REQUEST } from 'src/modules/application/source/constants/source.constants';
import {
  SourceActionKind,
  SourceEventAction,
  WorkItemType,
} from 'src/modules/application/source/types/source.enums';
import type { GroupedIssue } from 'src/modules/application/source/types/source-day.interface';
import { TaskFlag, TaskKind, WorkflowState } from 'src/modules/application/trait/types/trait.enums';
import { ActivityRule, EngagementLevel } from '../types/activity.enums';
import {
  at,
  createIssue,
  createMergeRequest,
  fact,
  issueLine,
  ME,
  OTHER,
  otherFact,
  othersMergeRequest,
  pushEvent,
  refEvent,
  toSignals,
} from './activity.fixture';

function ownKinds(line: Parameters<typeof toSignals>[0]) {
  return toSignals(line).own.map((item) => item.kind);
}

describe('ActivitySignals', () => {
  it('takes the kind from Conventional Commits after the labels and the work item type', () => {
    const kind = (title: string, issue: Partial<GroupedIssue> = {}) =>
      toSignals(
        issueLine(createIssue({ ...issue, mergeRequests: [createMergeRequest({ title })] })),
      ).kind;

    expect(kind('feat: the login page')).toBe(TaskKind.FEATURE);
    expect(kind('Draft: fix: a crash on save')).toBe(TaskKind.BUG);
    expect(kind('docs: the setup guide')).toBe(TaskKind.DOCUMENTATION);
    expect(kind('test: e2e for payments')).toBe(TaskKind.TEST_AUTOMATION);
    expect(kind('refactor: split the service')).toBe(TaskKind.MAINTENANCE);
    expect(kind('chore(deps): update eslint')).toBe(TaskKind.DEPENDENCY);
    expect(kind('fix(deps): update an http client')).toBe(TaskKind.DEPENDENCY);
    expect(kind('feat(server): the price list')).toBe(TaskKind.FEATURE);
    expect(kind('perf: faster search')).toBeNull();
    expect(kind('Resolve "a task"')).toBeNull();
    expect(kind('feat: the login page', { labels: ['type::bug'] })).toBe(TaskKind.BUG);
    expect(kind('feat: the login page', { workItemType: WorkItemType.INCIDENT })).toBe(
      TaskKind.INCIDENT,
    );
  });

  it('takes the prefix most commits agree on when no title has one', () => {
    const kind = (titles: string[]) =>
      toSignals(
        issueLine(
          createIssue({
            mergeRequests: [
              createMergeRequest({ title: 'Merge request 5', events: [pushEvent(at(11), titles)] }),
            ],
          }),
        ),
      ).kind;

    expect(kind(['fix: a typo', 'feat: the form', 'feat: the button'])).toBe(TaskKind.FEATURE);
    expect(kind(['fix: a typo', 'feat: the form'])).toBeNull();
    expect(kind(['test: the form', 'test: the button', 'fix: the form'])).toBe(TaskKind.BUG);
    expect(kind(['test: the form', 'test: the button'])).toBe(TaskKind.TEST_AUTOMATION);
    expect(kind(['test: the form', 'docs: the form', 'feat: the form', 'fix: a typo'])).toBeNull();
    expect(kind(['update the form'])).toBeNull();
  });

  it('sees work on tests only when every new commit of the day is about tests', () => {
    const tests = (titles: string[]) =>
      toSignals(
        issueLine(
          createIssue({
            mergeRequests: [createMergeRequest({ events: [pushEvent(at(11), titles)] })],
          }),
        ),
      ).tests;

    expect(tests(['test: the payment form'])).toBe(true);
    expect(tests(['fix(e2e): wait for the receipt', 'chore(tests): split the fixtures'])).toBe(
      true,
    );
    expect(tests(['feat: add account tests', 'fix: flaky unit-tests'])).toBe(true);
    expect(
      tests(['Поправил тесты оплаты', 'Добавил автотесты корзины', 'add e2e for payments']),
    ).toBe(true);
    expect(tests(['Обновил тест-кейсы', 'add cypress specs'])).toBe(true);
    expect(tests(['feat: test comment'])).toBe(false);
    expect(tests(['feat: delete test page', 'chore: test node_modules image cache'])).toBe(false);
    expect(tests(['test', 'testing the deploy', 'Настроил тест-стенд'])).toBe(false);
    expect(tests(['wip: add logs for tests', 'wip: add error handling'])).toBe(false);
    expect(tests(['fix: the build', 'test: the build'])).toBe(false);
    expect(tests([])).toBe(false);
  });

  it('takes the kind from the work item type only when the labels give none', () => {
    const kind = (workItemType: WorkItemType, labels: string[] = []) =>
      toSignals(issueLine(createIssue({ workItemType, labels }))).kind;

    expect(kind(WorkItemType.INCIDENT)).toBe(TaskKind.INCIDENT);
    expect(kind(WorkItemType.REQUIREMENT)).toBe(TaskKind.REQUIREMENTS);
    expect(kind(WorkItemType.TEST_CASE)).toBe(TaskKind.TEST_AUTOMATION);
    expect(kind(WorkItemType.EPIC)).toBe(TaskKind.EPIC);
    expect(kind(WorkItemType.INCIDENT, ['type::bug'])).toBe(TaskKind.BUG);
    expect(kind(WorkItemType.ISSUE)).toBeNull();
    expect(kind(WorkItemType.TASK)).toBeNull();
  });

  describe('accuracy rules', () => {
    it('drops closing a task that GitLab did on an own merge at any time of the day', () => {
      const closed = (value: string | null) =>
        toSignals(
          issueLine(
            createIssue({
              facts: [fact(SourceActionKind.CLOSED, at(16), { value })],
              mergeRequests: [
                createMergeRequest({ facts: [fact(SourceActionKind.MERGED, at(11))] }),
              ],
            }),
          ),
        ).dropped.map(({ rule }) => rule);

      expect(closed(SOURCE_CLOSED_BY_MERGE_REQUEST)).toEqual([ActivityRule.CLOSED_BY_MERGE]);
      expect(closed(null)).toEqual([]);
    });

    it('drops an action undone by the same person within two minutes', () => {
      const issue = createIssue({
        facts: [
          fact(SourceActionKind.LABEL_ADDED, at(17, 23, 39), { value: 'status::qa passed' }),
          fact(SourceActionKind.LABEL_REMOVED, at(17, 23, 42), { value: 'status::qa passed' }),
          fact(SourceActionKind.LABEL_ADDED, at(18, 23), { value: 'status::after review' }),
        ],
      });

      const signals = toSignals({ issue, event: null, pushes: [], mergeRequests: [] });

      expect(signals.changes.map((change) => change.state)).toEqual([
        WorkflowState.CHANGES_REQUESTED,
      ]);
    });

    it('keeps an action changed back after more than two minutes', () => {
      const issue = createIssue({
        facts: [
          fact(SourceActionKind.LABEL_ADDED, at(10), { value: 'status::review' }),
          fact(SourceActionKind.LABEL_REMOVED, at(10, 5), { value: 'status::review' }),
        ],
      });

      expect(toSignals({ issue, event: null, pushes: [], mergeRequests: [] }).changes).toHaveLength(
        1,
      );
    });

    it('makes the setup and the editing of a new task part of creating it', () => {
      const issue = createIssue({
        facts: [
          fact(SourceActionKind.OPENED, at(10)),
          fact(SourceActionKind.LABEL_ADDED, at(10, 1), { value: 'status::doing' }),
          fact(SourceActionKind.ASSIGNED, at(10, 1), { users: [OTHER] }),
          fact(SourceActionKind.STATUS_SET, at(10, 2), { value: 'In progress' }),
          fact(SourceActionKind.DESCRIPTION_CHANGED, at(15)),
          fact(SourceActionKind.LABEL_ADDED, at(16), { value: 'status::review' }),
        ],
      });

      const signals = toSignals({ issue, event: null, pushes: [], mergeRequests: [] });

      expect(signals.own.map((item) => item.kind)).toEqual([
        SourceActionKind.OPENED,
        SourceActionKind.LABEL_ADDED,
      ]);
      expect(signals.createdToday).toBe(true);
    });

    it('ignores the Status that GitLab sets on opening and closing', () => {
      const issue = createIssue({
        facts: [
          fact(SourceActionKind.CLOSED, at(17)),
          fact(SourceActionKind.STATUS_SET, at(17, 0, 2), { value: 'Done' }),
        ],
      });

      expect(ownKinds({ issue, event: null, pushes: [], mergeRequests: [] })).toEqual([
        SourceActionKind.CLOSED,
      ]);
    });

    it('makes closing an issue on merge part of the merge', () => {
      const mergeRequest = createMergeRequest({
        author: OTHER,
        assignees: [OTHER],
        facts: [fact(SourceActionKind.MERGED, at(16))],
      });
      const issue = createIssue({
        assignees: [OTHER],
        facts: [fact(SourceActionKind.CLOSED, at(16, 0, 30))],
        mergeRequests: [mergeRequest],
      });

      expect(ownKinds({ issue, event: null, pushes: [], mergeRequests: [mergeRequest] })).toEqual([
        SourceActionKind.MERGED,
      ]);
    });

    it('does not count approving one own merge request', () => {
      const own = createMergeRequest({ facts: [fact(SourceActionKind.APPROVED, at(11))] });
      const other = createMergeRequest({
        iid: 6,
        author: OTHER,
        assignees: [OTHER],
        facts: [fact(SourceActionKind.APPROVED, at(12))],
      });

      const signals = toSignals({
        issue: null,
        event: null,
        pushes: [],
        mergeRequests: [own, other],
      });

      expect(signals.own.map((item) => [item.kind, item.mergeRequestIid])).toEqual([
        [SourceActionKind.APPROVED, 6],
      ]);
      expect(signals.ownMergeRequests).toEqual([5]);
    });

    it('keeps the approval of a merge request assignee when the task belongs to a colleague', () => {
      const mergeRequest = othersMergeRequest({
        assignees: [ME],
        facts: [fact(SourceActionKind.APPROVED, at(11))],
      });

      const signals = toSignals(
        issueLine(createIssue({ assignees: [OTHER], mergeRequests: [mergeRequest] })),
      );

      expect(signals.ownMergeRequests).toEqual([]);
      expect(signals.own.map((item) => item.kind)).toEqual([SourceActionKind.APPROVED]);
    });

    it('drops removing oneself from the reviewers', () => {
      const mergeRequest = createMergeRequest({
        author: OTHER,
        assignees: [OTHER],
        facts: [
          fact(SourceActionKind.REVIEW_REQUESTED, at(10), { users: [ME] }),
          fact(SourceActionKind.REVIEW_REQUEST_REMOVED, at(15), { users: [ME] }),
        ],
      });

      expect(
        ownKinds({ issue: null, event: null, pushes: [], mergeRequests: [mergeRequest] }),
      ).toEqual([SourceActionKind.REVIEW_REQUESTED]);
    });

    it('makes a replacement of a label, an assignee or a reviewer one change', () => {
      const mergeRequest = createMergeRequest({
        facts: [
          fact(SourceActionKind.REVIEW_REQUEST_REMOVED, at(11), { users: [OTHER] }),
          fact(SourceActionKind.REVIEW_REQUESTED, at(11), { users: ['dev.third'] }),
        ],
      });
      const issue = createIssue({
        facts: [
          fact(SourceActionKind.LABEL_REMOVED, at(10), { value: 'status::doing' }),
          fact(SourceActionKind.LABEL_ADDED, at(10), { value: 'status::review' }),
          fact(SourceActionKind.UNASSIGNED, at(12), { users: [ME] }),
          fact(SourceActionKind.ASSIGNED, at(12, 0, 1), { users: [OTHER] }),
        ],
        mergeRequests: [mergeRequest],
      });

      expect(ownKinds({ issue, event: null, pushes: [], mergeRequests: [mergeRequest] })).toEqual([
        SourceActionKind.LABEL_ADDED,
        SourceActionKind.REVIEW_REQUESTED,
        SourceActionKind.ASSIGNED,
      ]);
    });

    it('counts a label set on the issue and its merge request once', () => {
      const mergeRequest = createMergeRequest({
        facts: [fact(SourceActionKind.LABEL_ADDED, at(12, 0, 5), { value: 'status::qa passed' })],
      });
      const issue = createIssue({
        facts: [fact(SourceActionKind.LABEL_ADDED, at(12), { value: 'status::qa passed' })],
        mergeRequests: [mergeRequest],
      });

      const signals = toSignals({ issue, event: null, pushes: [], mergeRequests: [mergeRequest] });

      expect(signals.changes).toHaveLength(1);
      expect(signals.changes[0].fact.mergeRequestIid).toBeNull();
    });

    it('names the rule that dropped each fact', () => {
      const mergeRequest = createMergeRequest({
        facts: [
          fact(SourceActionKind.OPENED, at(9)),
          fact(SourceActionKind.LABEL_ADDED, at(9, 1), { value: 'status::doing' }),
          fact(SourceActionKind.APPROVED, at(12)),
          fact(SourceActionKind.REVIEW_REQUEST_REMOVED, at(13), { users: [ME] }),
          fact(SourceActionKind.LABEL_ADDED, at(14, 0, 5), { value: 'status::qa passed' }),
          fact(SourceActionKind.MERGED, at(16, 59)),
        ],
      });
      const issue = createIssue({
        facts: [
          fact(SourceActionKind.LABEL_ADDED, at(10), { value: 'status::testing' }),
          fact(SourceActionKind.LABEL_REMOVED, at(10, 0, 3), { value: 'status::testing' }),
          fact(SourceActionKind.LABEL_REMOVED, at(11), { value: 'status::doing' }),
          fact(SourceActionKind.LABEL_ADDED, at(11), { value: 'status::review' }),
          fact(SourceActionKind.LABEL_ADDED, at(14), { value: 'status::qa passed' }),
          fact(SourceActionKind.CLOSED, at(17)),
          fact(SourceActionKind.STATUS_SET, at(17, 0, 2), { value: 'Done' }),
        ],
        mergeRequests: [mergeRequest],
      });

      expect(
        toSignals(issueLine(issue)).dropped.map(({ fact: item, rule }) => [item.kind, rule]),
      ).toEqual([
        [SourceActionKind.LABEL_ADDED, ActivityRule.SETUP],
        [SourceActionKind.LABEL_ADDED, ActivityRule.UNDONE],
        [SourceActionKind.LABEL_REMOVED, ActivityRule.UNDONE],
        [SourceActionKind.LABEL_REMOVED, ActivityRule.REPLACED],
        [SourceActionKind.APPROVED, ActivityRule.SELF_APPROVAL],
        [SourceActionKind.REVIEW_REQUEST_REMOVED, ActivityRule.SELF_REVIEW_REMOVAL],
        [SourceActionKind.LABEL_ADDED, ActivityRule.REPEATED],
        [SourceActionKind.CLOSED, ActivityRule.CLOSED_BY_MERGE],
        [SourceActionKind.STATUS_SET, ActivityRule.AUTOMATIC_STATUS],
      ]);
    });
  });

  describe('state and traits', () => {
    it('reads traits from the issue and all its merge requests at the start and the end', () => {
      const mergeRequest = createMergeRequest({
        labels: ['status::after review'],
        startOfDay: {
          ...createMergeRequest().startOfDay,
          labels: ['status::ready for qa', 'qa::returned'],
        },
      });
      const issue = createIssue({
        labels: ['type::bug'],
        status: 'Done',
        startOfDay: { ...createIssue().startOfDay, status: 'In progress' },
        mergeRequests: [mergeRequest],
      });

      const signals = toSignals({ issue, event: null, pushes: [], mergeRequests: [mergeRequest] });

      expect(signals.kind).toBe(TaskKind.BUG);
      expect(signals.startStates).toEqual([WorkflowState.IN_PROGRESS, WorkflowState.READY_FOR_QA]);
      expect(signals.endStates).toEqual([WorkflowState.CHANGES_REQUESTED, WorkflowState.DONE]);
      expect(signals.startFlags).toEqual([TaskFlag.RETURNED_FROM_QA]);
    });

    it('collects flags removed by anyone and the pushes of the day', () => {
      const mergeRequest = createMergeRequest({
        facts: [otherFact(SourceActionKind.LABEL_REMOVED, at(9), { value: 'needs-rebase' })],
        events: [pushEvent(at(11), ['fix: a', 'test: b'])],
      });

      const signals = toSignals({
        issue: null,
        event: null,
        pushes: [],
        mergeRequests: [mergeRequest],
      });

      expect(signals.removedFlags).toEqual([TaskFlag.NEEDS_REBASE]);
      expect(signals.pushes).toEqual([
        {
          time: Date.parse(at(11)),
          mergeRequestIid: 5,
          commitCount: 2,
          commitTitles: ['fix: a', 'test: b'],
          synced: false,
        },
      ]);
    });

    it('leaves the titles of merge commits out of the pushes', () => {
      const merge = {
        id: 'm1',
        title: "Merge branch 'main' into 12-login",
        merge: true,
        copied: false,
      };
      const mergeRequest = createMergeRequest({
        events: [
          refEvent(at(11), SourceEventAction.PUSHED_TO, {
            commitCount: 2,
            commitTitle: merge.title,
            commits: [{ id: 'c1', title: 'fix: the login', merge: false, copied: false }, merge],
          }),
          refEvent(at(12), SourceEventAction.PUSHED_TO, {
            commitCount: 1,
            commitTitle: merge.title,
            commits: [merge],
          }),
        ],
      });

      const signals = toSignals({
        issue: null,
        event: null,
        pushes: [],
        mergeRequests: [mergeRequest],
      });

      expect(signals.pushes.map(({ commitTitles }) => commitTitles)).toEqual([
        ['fix: the login'],
        [],
      ]);
    });

    it('marks a push that only updates the branch with merges, copies or known commits', () => {
      const copy = { id: 'c2', title: 'feat: the login', merge: false, copied: true };
      const merge = {
        id: 'm1',
        title: "Merge branch 'main' into 12-login",
        merge: true,
        copied: false,
      };
      const push = (time: string, data: Parameters<typeof refEvent>[2]) =>
        refEvent(time, SourceEventAction.PUSHED_TO, data);
      const mergeRequest = createMergeRequest({
        events: [
          push(at(9), { commitCount: 39, commits: [merge] }),
          push(at(10), { commitCount: 138, commits: [copy] }),
          push(at(11), { commitCount: 0 }),
          push(at(12), { commitCount: 2, commits: [copy, { ...copy, id: 'c3', copied: false }] }),
          push(at(13), { commitCount: 0, ref: null, refCount: 4 }),
          push(at(14), { commitCount: 3, commitTitle: 'fix: the cache' }),
        ],
      });

      const signals = toSignals({
        issue: null,
        event: null,
        pushes: [],
        mergeRequests: [mergeRequest],
      });

      expect(signals.pushes.map(({ commitTitles, synced }) => [commitTitles, synced])).toEqual([
        [[], true],
        [[], true],
        [[], true],
        [['feat: the login'], false],
        [[], false],
        [['fix: the cache'], false],
      ]);
    });

    it('knows the state a move to work came from', () => {
      const doing = fact(SourceActionKind.LABEL_ADDED, at(10), { value: 'status::doing' });
      const from = (issue: ReturnType<typeof createIssue>) =>
        toSignals(issueLine(issue)).changes.at(-1)?.returnedFrom;

      expect(
        from(
          createIssue({
            startOfDay: { ...createIssue().startOfDay, labels: ['status::testing'] },
            facts: [doing],
          }),
        ),
      ).toBe(WorkflowState.TESTING);
      expect(
        from(
          createIssue({
            facts: [
              otherFact(SourceActionKind.LABEL_ADDED, at(9), { value: 'status::review' }),
              doing,
            ],
          }),
        ),
      ).toBe(WorkflowState.REVIEW);
      expect(
        from(
          createIssue({
            startOfDay: { ...createIssue().startOfDay, labels: ['status::todo'] },
            facts: [doing],
          }),
        ),
      ).toBeNull();
    });

    it('counts a move back to work by someone who is not an assignee as a return', () => {
      const moved = otherFact(SourceActionKind.LABEL_ADDED, at(10), { value: 'status::doing' });
      const testing = { ...createIssue().startOfDay, labels: ['status::testing'] };
      const returnedAt = (assignees: string[]) =>
        toSignals(issueLine(createIssue({ assignees, startOfDay: testing, facts: [moved] })))
          .returnedAt;

      expect(returnedAt([ME])).toBe(Date.parse(at(10)));
      expect(returnedAt([ME, OTHER])).toBeNull();
    });

    it('knows when the task was returned to work', () => {
      const returnedAt = (issue: ReturnType<typeof createIssue>) =>
        toSignals(issueLine(issue)).returnedAt;
      const label = { value: 'qa::returned' };

      expect(
        returnedAt(
          createIssue({
            startOfDay: { ...createIssue().startOfDay, labels: ['status::after review'] },
          }),
        ),
      ).toBe(0);
      expect(
        returnedAt(
          createIssue({ facts: [otherFact(SourceActionKind.LABEL_ADDED, at(10), label)] }),
        ),
      ).toBe(Date.parse(at(10)));
      expect(
        returnedAt(createIssue({ facts: [fact(SourceActionKind.LABEL_ADDED, at(10), label)] })),
      ).toBeNull();
      expect(returnedAt(createIssue())).toBeNull();
    });

    it('sees an update of dependencies by the branch or the task kind', () => {
      const dependencies = (sourceBranch: string, labels: string[] = []) =>
        toSignals({
          issue: null,
          event: null,
          pushes: [],
          mergeRequests: [createMergeRequest({ sourceBranch, labels })],
        }).dependencies;

      expect(dependencies('renovate/eslint-10.x')).toBe(true);
      expect(dependencies('renovate-ac/eslint-10.x')).toBe(true);
      expect(dependencies('dependabot/npm_and_yarn/vite-7.1')).toBe(true);
      expect(dependencies('12-renovate-docs')).toBe(false);
      expect(dependencies('12-bump', ['type::dependency'])).toBe(true);
    });

    it('scores the engagement of an assignee and of an observer', () => {
      const own = createIssue({ mergeRequests: [createMergeRequest()] });
      const foreign = createIssue({ assignees: [OTHER], mergeRequests: [othersMergeRequest()] });

      expect(toSignals(issueLine(own)).engagement).toBe(EngagementLevel.PRIMARY);
      expect(toSignals(issueLine(foreign)).engagement).toBe(EngagementLevel.OBSERVER);
    });

    it('sees a dialog in a merge request and scores the engagement', () => {
      const mergeRequest = createMergeRequest({
        author: OTHER,
        assignees: [OTHER],
        facts: [
          otherFact(SourceActionKind.COMMENTED, at(10)),
          fact(SourceActionKind.COMMENTED, at(11)),
        ],
      });
      const issue = createIssue({ assignees: [OTHER], mergeRequests: [mergeRequest] });

      const signals = toSignals({ issue, event: null, pushes: [], mergeRequests: [mergeRequest] });

      expect(signals.dialog).toBe(true);
      expect(signals.assignee).toBe(false);
      expect(signals.engagement).toBe(EngagementLevel.MINOR);
    });
  });
});
