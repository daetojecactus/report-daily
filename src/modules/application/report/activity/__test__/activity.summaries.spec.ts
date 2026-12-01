import { describe, expect, it } from 'vitest';
import {
  SourceActionKind,
  SourceEventAction,
  SourceRefType,
} from 'src/modules/application/source/types/source.enums';
import type { GroupedIssue } from 'src/modules/application/source/types/source-day.interface';
import type { SourceFact } from 'src/modules/application/source/types/source.interface';
import { JobRole } from 'src/modules/application/user/types/user.enums';
import { ActivityAction, ActivityDetail } from '../types/activity.enums';
import {
  at,
  createIndex,
  createIssue,
  createMergeRequest,
  createService,
  fact,
  ME,
  otherFact,
  pushEvent,
  refEvent,
} from './activity.fixture';

const SPRINT = '2026-08-03 – 2026-08-16';

function summarize(issues: GroupedIssue[]) {
  const service = createService();
  const results = service.classify(
    {
      projects: [],
      issues,
      standaloneMergeRequests: [],
      standalonePushes: [],
      standaloneEvents: [],
    },
    { username: ME, role: JobRole.PROJECT_MANAGER },
    createIndex(),
  );
  return service
    .summarize(results, [])
    .map(({ action, details, results: lines }) => [
      action,
      details,
      lines.map(({ line }) => line.issue?.iid),
    ]);
}

function issue(iid: number, facts: SourceFact[], overrides: Partial<GroupedIssue> = {}) {
  return createIssue({ iid, facts, ...overrides });
}

const sprint = (minute: number) =>
  fact(SourceActionKind.ITERATION_SET, at(10, minute), { value: SPRINT });

describe('ActivitySummaries', () => {
  it('sums up one planning action over three or more issues', () => {
    expect(
      summarize([issue(1, [sprint(1)]), issue(2, [sprint(2)]), issue(3, [sprint(3)])]),
    ).toEqual([[ActivityAction.PLANNED, [ActivityDetail.ITERATION], [1, 2, 3]]]);
    expect(summarize([issue(1, [sprint(1)]), issue(2, [sprint(2)])])).toEqual([]);
  });

  it('sums up only inside one project', () => {
    expect(
      summarize([
        issue(1, [sprint(1)]),
        issue(2, [sprint(2)]),
        issue(3, [sprint(3)], { projectId: 2 }),
        issue(4, [sprint(4)], { projectId: 2 }),
      ]),
    ).toEqual([]);
    expect(
      summarize([
        issue(1, [sprint(1)]),
        issue(2, [sprint(2)], { projectId: 2 }),
        issue(3, [sprint(3)]),
        issue(4, [sprint(4)]),
      ]),
    ).toEqual([[ActivityAction.PLANNED, [ActivityDetail.ITERATION], [1, 3, 4]]]);
  });

  it('keeps an issue with another own action out of the summary', () => {
    expect(
      summarize([
        issue(1, [sprint(1)]),
        issue(2, [sprint(2)]),
        issue(3, [sprint(3), fact(SourceActionKind.COMMENTED, at(11))]),
      ]),
    ).toEqual([]);
  });

  it('keeps different details and a line left out of the report apart', () => {
    const milestone = (minute: number) =>
      fact(SourceActionKind.MILESTONE_SET, at(10, minute), { value: '17.5' });

    expect(
      summarize([
        issue(1, [sprint(1)]),
        issue(2, [sprint(2)]),
        issue(3, [milestone(3)]),
        issue(4, [sprint(4)], { labels: ['type::ignore'] }),
      ]),
    ).toEqual([]);
  });

  it('sums up assignments of three tasks', () => {
    const assign = (minute: number) =>
      fact(SourceActionKind.ASSIGNED, at(10, minute), { users: ['dev.other'] });

    expect(
      summarize([issue(1, [assign(1)]), issue(2, [assign(2)]), issue(3, [assign(3)])]),
    ).toEqual([[ActivityAction.ASSIGNED, [], [1, 2, 3]]]);
  });

  it('sums up dependency work across projects with their names, but not inside one project', () => {
    const projects = [1, 2, 3].map((id) => ({
      id,
      name: `project-${id}`,
      path: `group/project-${id}`,
      webUrl: '',
    }));
    const update = (projectId: number, iid: number) =>
      createMergeRequest({
        projectId,
        iid,
        sourceBranch: 'renovate/packages',
        events: [pushEvent(at(11))],
      });
    const collect = (mergeRequests: ReturnType<typeof update>[]) => {
      const service = createService();
      const results = service.classify(
        {
          projects,
          issues: [],
          standaloneMergeRequests: mergeRequests,
          standalonePushes: [],
          standaloneEvents: [],
        },
        { username: ME, role: JobRole.DEVELOPER },
        createIndex(),
      );
      return service
        .summarize(results, projects)
        .map(({ action, details, projects: names }) => [action, details.toSorted(), names]);
    };

    expect(collect([update(1, 5), update(2, 6), update(3, 7)])).toEqual([
      [ActivityAction.CODE, [ActivityDetail.DEPENDENCIES], ['project-1', 'project-2', 'project-3']],
    ]);
    expect(collect([update(1, 5), update(1, 6), update(1, 7)])).toEqual([]);
    expect(
      collect([
        { ...update(1, 5), lastCommitAt: '2026-07-01T10:00:00.000Z' },
        update(2, 6),
        update(3, 7),
      ]).map(([action, , names]) => [action, names]),
    ).toEqual([[ActivityAction.CODE, ['project-1', 'project-2', 'project-3']]]);
    expect(
      collect(
        [1, 2, 3].map((id) => ({
          ...update(id, id + 4),
          author: 'renovate-bot',
          facts: [
            fact(SourceActionKind.MERGED, at(15)),
            ...(id === 1 ? [otherFact(SourceActionKind.APPROVED, at(9))] : []),
          ],
        })),
      ).map(([action, , names]) => [action, names]),
    ).toEqual([[ActivityAction.MERGED, ['project-1', 'project-2', 'project-3']]]);
  });

  it('sums up label changes of three tasks of a project', () => {
    const label = (minute: number) =>
      fact(SourceActionKind.LABEL_ADDED, at(10, minute), { value: 'team::web' });

    expect(summarize([issue(1, [label(1)]), issue(2, [label(2)]), issue(3, [label(3)])])).toEqual([
      [ActivityAction.EDITED, [ActivityDetail.LABELS], [1, 2, 3]],
    ]);
    expect(
      summarize([
        issue(1, [fact(SourceActionKind.TITLE_CHANGED, at(10, 1))]),
        issue(2, [fact(SourceActionKind.TITLE_CHANGED, at(10, 2))]),
        issue(3, [fact(SourceActionKind.TITLE_CHANGED, at(10, 3))]),
      ]),
    ).toEqual([]);
  });

  it('sums up the same branch in several projects, but not different branches', () => {
    const projects = [1, 2, 3].map((id) => ({ id, name: `project-${id}`, path: '', webUrl: '' }));
    const collect = (refs: string[]) => {
      const service = createService();
      const results = service.classify(
        {
          projects,
          issues: [],
          standaloneMergeRequests: [],
          standalonePushes: refs.map((ref, index) => ({
            projectId: index + 1,
            ref,
            refType: SourceRefType.BRANCH,
            mainBranch: false,
            webUrl: null,
            events: [pushEvent(at(11))],
          })),
          standaloneEvents: [],
        },
        { username: ME, role: JobRole.DEVELOPER },
        createIndex(),
      );
      return service.summarize(results, projects).map(({ projects: names }) => names);
    };

    expect(collect(['restore-dev', 'restore-dev', 'restore-dev'])).toEqual([
      ['project-1', 'project-2', 'project-3'],
    ]);
    expect(collect(['login', 'cart', 'menu'])).toEqual([]);
  });

  it('sums up deleted branches in several projects whatever their names', () => {
    const projects = [1, 2, 3].map((id) => ({ id, name: `project-${id}`, path: '', webUrl: '' }));
    const service = createService();
    const results = service.classify(
      {
        projects,
        issues: [],
        standaloneMergeRequests: [],
        standalonePushes: ['restore-dev-1a', 'restore-dev-2b', 'restore-dev-3c'].map(
          (ref, index) => ({
            projectId: index + 1,
            ref,
            refType: SourceRefType.BRANCH,
            mainBranch: false,
            webUrl: null,
            events: [refEvent(at(11), SourceEventAction.DELETED)],
          }),
        ),
        standaloneEvents: [],
      },
      { username: ME, role: JobRole.DEVELOPER },
      createIndex(),
    );

    expect(service.summarize(results, projects).map(({ projects: names }) => names)).toEqual([
      ['project-1', 'project-2', 'project-3'],
    ]);
  });

  it('sums up estimates and moves too, but never code or comments', () => {
    const weight = (minute: number) =>
      fact(SourceActionKind.WEIGHT_SET, at(10, minute), { value: '3' });
    const comment = (minute: number) => fact(SourceActionKind.COMMENTED, at(10, minute));

    expect(
      summarize([issue(1, [weight(1)]), issue(2, [weight(2)]), issue(3, [weight(3)])]),
    ).toEqual([[ActivityAction.ESTIMATED, [], [1, 2, 3]]]);
    expect(
      summarize([issue(1, [comment(1)]), issue(2, [comment(2)]), issue(3, [comment(3)])]),
    ).toEqual([]);
  });
});
