import { Injectable } from '@nestjs/common';
import type { DayRange } from 'src/common/types/date.interface';
import { isWithinDay } from 'src/common/utils/date.util';
import { GitLabState } from 'src/modules/vendors/gitlab/types/gitlab.enums';
import type { GitLabEvent } from 'src/modules/vendors/gitlab/types/gitlab-event.interface';
import type {
  GitLabLabelEvent,
  GitLabNote,
} from 'src/modules/vendors/gitlab/types/gitlab-history.interface';
import type {
  GitLabCommit,
  GitLabPushCommits,
} from 'src/modules/vendors/gitlab/types/gitlab.interface';
import type {
  CleanEvent,
  CleanLabelEvent,
  CleanNote,
  SourceTextChange,
} from '../types/source.interface';
import type {
  GroupedDailyData,
  GroupedIssue,
  GroupedMergeRequest,
  StandalonePush,
} from '../types/source-day.interface';
import { SourceEventAction, SourceRefType, SourceTargetType } from '../types/source.enums';
import {
  GITLAB_SOURCE_ITEM_STATES,
  GITLAB_SOURCE_LABEL_ACTIONS,
  GITLAB_SOURCE_REF_TYPES,
  GITLAB_SOURCE_WORK_ITEM_TYPES,
} from './constants/gitlab-source-events.constants';
import {
  GITLAB_SOURCE_MILESTONES_PATH,
  GITLAB_SOURCE_REF_LIST_PATHS,
  GITLAB_SOURCE_REF_PATHS,
  GITLAB_SOURCE_URL_PARENTHESES,
  GITLAB_SOURCE_URL_PATH_SEPARATOR,
  GITLAB_SOURCE_WIKIS_PATH,
} from './constants/gitlab-source-urls.constants';
import { GitLabSourceFacts } from './gitlab-source.facts';
import { GitLabSourceHistory } from './gitlab-source.history';
import { GitLabSourceNotes } from './gitlab-source.notes';
import type {
  DayActivity,
  IssueActivity,
  MergeRequestActivity,
  SourceBranch,
  SourceBuildContext,
  SourceEmployee,
  SourceEvents,
  SourceTarget,
} from './types/gitlab-source.interface';

@Injectable()
export class GitLabSourceBuilder {
  constructor(
    private readonly gitlabSourceHistory: GitLabSourceHistory,
    private readonly gitlabSourceFacts: GitLabSourceFacts,
    private readonly gitlabSourceNotes: GitLabSourceNotes,
  ) {}

  build(
    activity: DayActivity,
    day: DayRange,
    employee: SourceEmployee,
    descriptionChanges: Map<number, SourceTextChange>,
  ): GroupedDailyData {
    const standalonePushes = new Set(
      [...activity.pushes, ...activity.directPushes].flatMap(({ events }) =>
        events.map((event) => event.id),
      ),
    );
    const context: SourceBuildContext = {
      day,
      employee,
      pushCommits: activity.pushCommits,
      standalonePushes,
      lineCommits: this.findLineCommits(activity.pushCommits, standalonePushes),
      projectUrls: new Map(activity.projects.map((project) => [project.id, project.web_url])),
      descriptionChanges,
      reciprocalNotes: this.findReciprocalNotes(activity, day, employee),
    };
    return {
      projects: activity.projects.map((project) => ({
        id: project.id,
        name: project.name,
        path: project.path_with_namespace,
        webUrl: project.web_url,
      })),
      issues: activity.issues.map((issue) => this.buildIssue(issue, context)),
      standaloneMergeRequests: activity.mergeRequests.map((mergeRequest) =>
        this.buildMergeRequest(mergeRequest, context),
      ),
      standalonePushes: [
        ...activity.pushes.map((push) => this.buildPush(push, context, false)),
        ...activity.directPushes.map((push) => this.buildPush(push, context, true)),
        ...activity.refs.map(({ target, events }) => ({
          ...target,
          mainBranch: false,
          webUrl: this.toRefUrl(context, target.projectId, target.ref, target.refType, events),
          events: this.cleanEvents(events, context),
        })),
      ],
      standaloneEvents: activity.targets.map((target) => ({
        projectId: target.target.projectId,
        targetType: target.target.targetType,
        title: target.target.title,
        webUrl: this.toTargetUrl(context, target),
        events: this.cleanEvents(target.events, context),
      })),
    };
  }

  private buildPush(
    { target, events }: SourceEvents<SourceBranch>,
    context: SourceBuildContext,
    mainBranch: boolean,
  ): StandalonePush {
    return {
      projectId: target.projectId,
      ref: target.branch,
      refType: SourceRefType.BRANCH,
      mainBranch,
      webUrl: this.toRefUrl(context, target.projectId, target.branch, SourceRefType.BRANCH, events),
      events: this.cleanEvents(events, context),
    };
  }

  private toRefUrl(
    { projectUrls }: SourceBuildContext,
    projectId: number,
    ref: string | null,
    refType: SourceRefType,
    events: GitLabEvent[],
  ) {
    const projectUrl = projectUrls.get(projectId);
    if (!projectUrl || this.findLatest(events)?.action_name === SourceEventAction.DELETED) {
      return null;
    }
    return ref === null
      ? `${projectUrl}${GITLAB_SOURCE_REF_LIST_PATHS[refType]}`
      : `${projectUrl}${GITLAB_SOURCE_REF_PATHS[refType]}${this.toUrlPath(ref)}`;
  }

  private toTargetUrl(
    { projectUrls }: SourceBuildContext,
    { target, events }: SourceEvents<SourceTarget>,
  ) {
    const projectUrl = projectUrls.get(target.projectId);
    if (!projectUrl || this.findLatest(events)?.action_name === SourceEventAction.DESTROYED) {
      return null;
    }
    if (target.targetType === SourceTargetType.PROJECT) {
      return projectUrl;
    }
    if (target.targetType === SourceTargetType.MILESTONE) {
      const iid = events.find((event) => event.target_iid !== null)?.target_iid;
      return iid ? `${projectUrl}${GITLAB_SOURCE_MILESTONES_PATH}${iid}` : null;
    }
    const slug = events.find((event) => event.wiki_page)?.wiki_page?.slug;
    return slug ? `${projectUrl}${GITLAB_SOURCE_WIKIS_PATH}${this.toUrlPath(slug)}` : null;
  }

  private findLatest(events: GitLabEvent[]) {
    return events
      .toSorted((left, right) => Date.parse(left.created_at) - Date.parse(right.created_at))
      .at(-1);
  }

  private toUrlPath(value: string) {
    return value
      .split(GITLAB_SOURCE_URL_PATH_SEPARATOR)
      .map((part) =>
        encodeURIComponent(part).replace(
          GITLAB_SOURCE_URL_PARENTHESES,
          (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
        ),
      )
      .join(GITLAB_SOURCE_URL_PATH_SEPARATOR);
  }

  private findLineCommits(
    pushCommits: Map<number, GitLabPushCommits>,
    standalonePushes: Set<number>,
  ) {
    return new Set(
      [...pushCommits]
        .filter(([eventId]) => !standalonePushes.has(eventId))
        .flatMap(([, push]) => push.commits.map((commit) => commit.id)),
    );
  }

  private findReciprocalNotes(activity: DayActivity, day: DayRange, employee: SourceEmployee) {
    const items = [
      ...activity.issues.map(({ issue, notes }) => ({ item: issue, notes })),
      ...[
        ...activity.issues.flatMap((issue) => issue.mergeRequests),
        ...activity.mergeRequests,
      ].map(({ mergeRequest, notes }) => ({ item: mergeRequest, notes })),
    ];
    return this.gitlabSourceNotes.findReciprocalLinks(
      items.flatMap(({ item, notes }) =>
        notes
          .filter((note) => note.author.id === employee.id && isWithinDay(note.created_at, day))
          .map((note) => ({
            note,
            item: `${'source_branch' in item ? '!' : '#'}${item.project_id}:${item.iid}`,
          })),
      ),
    );
  }

  private buildIssue(activity: IssueActivity, context: SourceBuildContext): GroupedIssue {
    const { issue, notes, labelEvents, stateEvents } = activity;
    const { day } = context;
    return {
      projectId: issue.project_id,
      iid: issue.iid,
      title: issue.title,
      state:
        GITLAB_SOURCE_ITEM_STATES[
          this.gitlabSourceHistory.resolveStateAt(issue.state, stateEvents, day.end)
        ],
      closedOnReportDate: this.gitlabSourceHistory.hasStateChangeOnDate(
        stateEvents,
        day,
        GitLabState.CLOSED,
      ),
      webUrl: issue.web_url,
      workItemType: GITLAB_SOURCE_WORK_ITEM_TYPES.get(issue.issue_type ?? '') ?? null,
      labels: this.gitlabSourceHistory.restoreLabels(issue.labels, labelEvents, day.end),
      createdAt: issue.created_at,
      assignees: this.gitlabSourceHistory.restoreAssignees(issue.assignees, notes, day.end),
      status: this.gitlabSourceHistory.resolveStatus(notes, day.end),
      milestone: this.gitlabSourceHistory.restorePlan(activity.milestones, day.end),
      iteration: this.gitlabSourceHistory.restorePlan(activity.iterations, day.end),
      weight: this.gitlabSourceHistory.restoreWeight(
        issue.weight ?? null,
        activity.weightEvents,
        day.end,
      ),
      timeSpent: this.gitlabSourceHistory.resolveTimeSpent(notes, context.employee.id, day),
      startOfDay: {
        state:
          GITLAB_SOURCE_ITEM_STATES[
            this.gitlabSourceHistory.resolveStateAt(issue.state, stateEvents, day.start)
          ],
        labels: this.gitlabSourceHistory.restoreLabels(issue.labels, labelEvents, day.start),
        assignees: this.gitlabSourceHistory.restoreAssignees(issue.assignees, notes, day.start),
        status: this.gitlabSourceHistory.resolveStatus(notes, day.start),
        milestone: this.gitlabSourceHistory.restorePlan(activity.milestones, day.start),
        iteration: this.gitlabSourceHistory.restorePlan(activity.iterations, day.start),
        weight: this.gitlabSourceHistory.restoreWeight(
          issue.weight ?? null,
          activity.weightEvents,
          day.start,
        ),
      },
      facts: this.gitlabSourceFacts.resolve(issue, activity, context),
      events: this.cleanEvents(activity.events, context),
      notes: this.cleanNotes(notes, day),
      labelEvents: this.cleanLabelEvents(labelEvents, day),
      mergeRequests: activity.mergeRequests.map((mergeRequest) =>
        this.buildMergeRequest(mergeRequest, context),
      ),
      pushes: activity.pushes.map((push) => this.buildPush(push, context, false)),
    };
  }

  private buildMergeRequest(
    activity: MergeRequestActivity,
    context: SourceBuildContext,
  ): GroupedMergeRequest {
    const { mergeRequest, notes, labelEvents, stateEvents } = activity;
    const { day } = context;
    return {
      projectId: mergeRequest.project_id,
      iid: mergeRequest.iid,
      title: mergeRequest.title,
      state:
        GITLAB_SOURCE_ITEM_STATES[
          this.gitlabSourceHistory.resolveStateAt(mergeRequest.state, stateEvents, day.end)
        ],
      mergedOnReportDate: this.gitlabSourceHistory.hasStateChangeOnDate(
        stateEvents,
        day,
        GitLabState.MERGED,
      ),
      draft: this.gitlabSourceHistory.restoreDraft(mergeRequest.draft ?? false, notes, day.end),
      webUrl: mergeRequest.web_url,
      sourceBranch: mergeRequest.source_branch,
      labels: this.gitlabSourceHistory.restoreLabels(mergeRequest.labels, labelEvents, day.end),
      createdAt: mergeRequest.created_at,
      lastCommitAt: this.gitlabSourceHistory.resolveLastCommitBeforeDate(activity.commits, day),
      author: mergeRequest.author?.username ?? null,
      assignees: this.gitlabSourceHistory.restoreAssignees(mergeRequest.assignees, notes, day.end),
      reviewers: this.gitlabSourceHistory.resolveReviewers(mergeRequest, notes, day.end),
      closesIssues: activity.closingIssues.map((issue) => ({
        projectId: issue.project_id,
        iid: issue.iid,
        title: issue.title,
        webUrl: issue.web_url,
      })),
      milestone: this.gitlabSourceHistory.restorePlan(activity.milestones, day.end),
      timeSpent: this.gitlabSourceHistory.resolveTimeSpent(notes, context.employee.id, day),
      startOfDay: {
        state:
          GITLAB_SOURCE_ITEM_STATES[
            this.gitlabSourceHistory.resolveStateAt(mergeRequest.state, stateEvents, day.start)
          ],
        labels: this.gitlabSourceHistory.restoreLabels(mergeRequest.labels, labelEvents, day.start),
        assignees: this.gitlabSourceHistory.restoreAssignees(
          mergeRequest.assignees,
          notes,
          day.start,
        ),
        status: null,
        milestone: this.gitlabSourceHistory.restorePlan(activity.milestones, day.start),
        reviewers: this.gitlabSourceHistory.restoreReviewers(mergeRequest, notes, day.start),
        draft: this.gitlabSourceHistory.restoreDraft(mergeRequest.draft ?? false, notes, day.start),
      },
      facts: this.gitlabSourceFacts.resolve(mergeRequest, activity, context),
      events: this.cleanEvents(activity.events, context),
      notes: this.cleanNotes(notes, day),
      labelEvents: this.cleanLabelEvents(labelEvents, day),
      reviewThreads: this.gitlabSourceHistory.resolveReviewThreads(notes, day.end),
    };
  }

  private cleanEvents(events: GitLabEvent[], context: SourceBuildContext): CleanEvent[] {
    return events.map((event) => ({
      id: event.id,
      projectId: event.project_id,
      actionName: event.action_name,
      targetType: event.target_type,
      targetTitle: event.target_title,
      createdAt: event.created_at,
      pushData: event.push_data && {
        commitCount: event.push_data.commit_count,
        action: event.push_data.action,
        refType: GITLAB_SOURCE_REF_TYPES[event.push_data.ref_type],
        ref: event.push_data.ref,
        refCount: event.push_data.ref_count,
        commitTitle: event.push_data.commit_title,
        commits: this.cleanCommits(event.id, context),
      },
      noteBody: event.note?.body,
    }));
  }

  private cleanCommits(
    eventId: number,
    { pushCommits, standalonePushes, lineCommits, day }: SourceBuildContext,
  ) {
    const push = pushCommits.get(eventId);
    if (!push) {
      return [];
    }
    const standalone = standalonePushes.has(eventId);
    return (push.rewritten ? this.findCreatedCommits(push.commits, day) : push.commits).map(
      (commit) => ({
        id: commit.id,
        title: commit.title,
        merge: (commit.parent_ids?.length ?? 0) > 1,
        copied:
          (standalone && lineCommits.has(commit.id)) ||
          (push.rewritten && Date.parse(commit.authored_date ?? commit.created_at) < day.start),
      }),
    );
  }

  private findCreatedCommits(commits: GitLabCommit[], day: DayRange) {
    const head = commits.at(-1);
    if (!head) {
      return [];
    }
    const created: GitLabCommit[] = [];
    for (const commit of commits.toReversed()) {
      if (
        commit.committer_email !== head.committer_email ||
        Date.parse(commit.committed_date ?? commit.created_at) < day.start
      ) {
        break;
      }
      created.unshift(commit);
    }
    return created.length ? created : [head];
  }

  private cleanNotes(notes: GitLabNote[], day: DayRange): CleanNote[] {
    return notes
      .filter((note) => isWithinDay(note.created_at, day))
      .map((note) => ({
        id: note.id,
        body: note.body,
        authorUsername: note.author.username,
        authorName: note.author.name,
        createdAt: note.created_at,
        system: note.system,
        noteableType: note.noteable_type,
        resolvable: note.resolvable,
        resolved: note.resolved,
      }));
  }

  private cleanLabelEvents(labelEvents: GitLabLabelEvent[], day: DayRange): CleanLabelEvent[] {
    return labelEvents.flatMap((event) =>
      event.label && isWithinDay(event.created_at, day)
        ? [
            {
              id: event.id,
              labelName: event.label.name,
              action: GITLAB_SOURCE_LABEL_ACTIONS[event.action],
              createdAt: event.created_at,
              username: event.user.username,
            },
          ]
        : [],
    );
  }
}
