import { describe, expect, it } from 'vitest';
import { Language } from 'src/modules/application/i18n/types/i18n.enums';
import { I18nService } from 'src/modules/application/i18n/i18n.service';
import { SOURCE_CLOSED_BY_MERGE_REQUEST } from 'src/modules/application/source/constants/source.constants';
import {
  ItemState,
  SourceActionKind,
  SourceEventAction,
  SourceRefType,
  SourceTargetType,
} from 'src/modules/application/source/types/source.enums';
import { Gender, JobRole } from 'src/modules/application/user/types/user.enums';
import { ActivityAction, ActivityDetail } from '../../activity/types/activity.enums';
import type { ActivityCandidate, ActivityLine } from '../../activity/types/activity.interface';
import {
  at,
  choose,
  createIndex,
  createIssue,
  createService,
  createMergeRequest,
  fact,
  issueLine,
  othersMergeRequest,
  ME,
  otherFact,
  pushEvent,
  pushLine,
  refEvent,
  toSignals,
} from '../../activity/__test__/activity.fixture';
import { PHRASE_RULES } from '../constants/phrase-rules.constants';
import { PhraseContext, ReportPhrase } from '../types/phrase.enums';
import { PhraseService } from '../phrase.service';

function describeLine(
  line: ActivityLine,
  { role = JobRole.DEVELOPER, gender = Gender.MALE, language = Language.RU } = {},
) {
  return new PhraseService().describe(
    { line, signals: toSignals(line, role), choice: choose(line, role), excluded: false },
    gender,
    new I18nService().getLocale(language),
  );
}

function mergedBug() {
  const mergeRequest = createMergeRequest({
    mergedOnReportDate: true,
    facts: [fact(SourceActionKind.MERGED, at(15))],
  });
  return issueLine(
    createIssue({
      labels: ['type::bug'],
      startOfDay: { ...createIssue().startOfDay, labels: ['type::bug', 'status::qa passed'] },
      mergeRequests: [mergeRequest],
    }),
  );
}

const SPRINT = '2026-11-05 – 2026-11-18';

function planned(
  iid: number,
  facts = [fact(SourceActionKind.ITERATION_SET, at(10), { value: SPRINT })],
) {
  return createIssue({ iid, title: `Issue ${iid}`, facts });
}

function summarize(
  issues: ReturnType<typeof createIssue>[],
  { gender = Gender.MALE, language = Language.RU } = {},
) {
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
    .map((summary) =>
      new PhraseService().summarize(summary, gender, new I18nService().getLocale(language)),
    );
}

function mergeRequestLine(mergeRequest = createMergeRequest()): ActivityLine {
  return { issue: null, mergeRequests: [mergeRequest], pushes: [], event: null };
}

describe('PhraseService', () => {
  it('has a phrase for every action and uses every phrase', () => {
    const fallbacks = PHRASE_RULES.filter((rule) => Object.keys(rule).length === 2);

    expect(
      Object.values(ActivityAction).filter(
        (action) => !fallbacks.some((rule) => rule.action === action),
      ),
    ).toEqual([]);
    expect(
      Object.values(ReportPhrase).filter(
        (phrase) => !PHRASE_RULES.some((rule) => rule.phrase === phrase),
      ),
    ).toEqual([]);
  });

  it('names the outcome by the task kind and tells after what it came, in both forms and languages', () => {
    expect(describeLine(mergedBug())).toBe('Исправил баг после тестирования «Issue 12»');
    expect(describeLine(mergedBug(), { gender: Gender.FEMALE })).toBe(
      'Исправила баг после тестирования «Issue 12»',
    );
    expect(describeLine(mergedBug(), { language: Language.EN })).toBe(
      'Fixed a bug after testing “Issue 12”',
    );
  });

  it('does not tell after what it came when a part of the action already says it', () => {
    const part = (action: ActivityAction) => ({ action }) as ActivityCandidate;
    const merged = {
      action: ActivityAction.MERGED_OTHER,
      details: [ActivityDetail.AFTER_APPROVAL],
      parts: [] as ActivityCandidate[],
    } as ActivityCandidate;
    const service = new PhraseService();

    expect(service.findContext(merged)).toBe(PhraseContext.AFTER_APPROVAL);
    expect(
      service.findContext({
        ...merged,
        parts: [part(ActivityAction.APPROVED), part(ActivityAction.MERGED_OTHER)],
      }),
    ).toBeNull();
  });

  it('takes an urgent merge request without a task for a hotfix', () => {
    expect(
      describeLine(
        mergeRequestLine(
          createMergeRequest({
            labels: ['priority::critical'],
            mergedOnReportDate: true,
            facts: [fact(SourceActionKind.MERGED, at(15))],
          }),
        ),
      ),
    ).toBe('Выпустил хотфикс «Merge request 5»');
  });

  it('words an approval by the role of the employee', () => {
    const approved = mergeRequestLine(
      othersMergeRequest({ facts: [fact(SourceActionKind.APPROVED, at(11))] }),
    );

    expect(describeLine(approved)).toBe('Одобрил мердж-реквест «Merge request 5»');
    expect(describeLine(approved, { role: JobRole.QA })).toBe(
      'Протестировал и одобрил «Merge request 5»',
    );
  });

  it('says that a task passed testing with an approval only when there was one', () => {
    const passed = (facts = [fact(SourceActionKind.APPROVED, at(13))]) =>
      issueLine(
        createIssue({
          labels: ['status::qa passed'],
          facts: [fact(SourceActionKind.LABEL_ADDED, at(14), { value: 'status::qa passed' })],
          mergeRequests: [othersMergeRequest({ facts })],
        }),
      );

    expect(describeLine(passed(), { role: JobRole.QA })).toBe('Протестировал и одобрил «Issue 12»');
    expect(describeLine(passed([]), { role: JobRole.QA })).toBe(
      'Протестировал без замечаний «Issue 12»',
    );
    expect(describeLine(passed([]), { gender: Gender.FEMALE })).toBe(
      'Отметила, что задача прошла тестирование «Issue 12»',
    );
  });

  it('words a review handed over, a reviewer assigned and comments of a tester', () => {
    const request = fact(SourceActionKind.REVIEW_REQUESTED, at(10), { users: ['dev.third'] });
    const leave = fact(SourceActionKind.REVIEW_REQUEST_REMOVED, at(10), { users: [ME] });
    const comment = fact(SourceActionKind.COMMENTED, at(11));
    const line = (facts: ReturnType<typeof fact>[]) =>
      mergeRequestLine(othersMergeRequest({ title: 'Draft: Resolve "Fix  the login "', facts }));

    expect(describeLine(line([request, leave]), { role: JobRole.QA })).toBe(
      'Передал проверку коллеге «Fix the login»',
    );
    expect(describeLine(line([request]))).toBe('Назначил ревьюера «Fix the login»');
    expect(describeLine(line([comment]), { role: JobRole.QA, language: Language.EN })).toBe(
      'Commented on “Fix the login”',
    );
    expect(describeLine(line([comment]))).toBe('Оставил замечания по коду «Fix the login»');
  });

  it('tells who merged the changes that completed a task', () => {
    const completed = issueLine(
      createIssue({
        closedOnReportDate: true,
        mergeRequests: [othersMergeRequest({ mergedOnReportDate: true })],
      }),
    );
    const closed = issueLine(
      createIssue({
        facts: [fact(SourceActionKind.CLOSED, at(14), { value: SOURCE_CLOSED_BY_MERGE_REQUEST })],
        mergeRequests: [createMergeRequest({ facts: [fact(SourceActionKind.CLOSED, at(15))] })],
      }),
    );

    expect(describeLine(completed)).toBe('Завершил задачу, изменения влиты «Issue 12»');
    expect(describeLine(closed)).toBe('Влил изменения и завершил задачу «Issue 12»');
  });

  it('finishes the work of a task that passed testing the same day', () => {
    expect(
      describeLine(
        issueLine(
          createIssue({
            labels: ['status::qa passed'],
            facts: [
              otherFact(SourceActionKind.LABEL_ADDED, at(14), { value: 'status::qa passed' }),
            ],
            mergeRequests: [createMergeRequest({ events: [pushEvent(at(11))] })],
          }),
        ),
        { gender: Gender.FEMALE },
      ),
    ).toBe('Завершила работу, задача прошла тестирование «Issue 12»');
  });

  it('builds E2E coverage only as a tester', () => {
    const merged = issueLine(
      createIssue({
        labels: ['test::e2e required'],
        mergeRequests: [
          createMergeRequest({
            mergedOnReportDate: true,
            facts: [fact(SourceActionKind.MERGED, at(15))],
          }),
        ],
      }),
    );

    expect(describeLine(merged, { role: JobRole.QA })).toBe('Разработал E2E-покрытие «Issue 12»');
    expect(describeLine(merged)).toBe('Влил изменения и завершил задачу «Issue 12»');
  });

  it('adds the state of the task to a weak own action', () => {
    expect(
      describeLine(
        issueLine(
          createIssue({
            labels: ['status::testing'],
            facts: [fact(SourceActionKind.COMMENTED, at(10))],
          }),
        ),
      ),
    ).toBe('Прокомментировал «Issue 12» · задача на тестировании');
    expect(
      describeLine(
        issueLine(
          createIssue({
            state: ItemState.CLOSED,
            facts: [fact(SourceActionKind.COMMENTED, at(10))],
          }),
        ),
        { language: Language.EN },
      ),
    ).toBe('Commented on “Issue 12” · task closed');
  });

  it('describes a line without own actions by the state of the task', () => {
    expect(describeLine(issueLine(createIssue({ labels: ['status::testing'] })))).toBe(
      'Задача на тестировании «Issue 12»',
    );
    expect(describeLine(issueLine(createIssue({ state: ItemState.CLOSED })))).toBe(
      'Задача закрыта «Issue 12»',
    );
    expect(describeLine(issueLine(createIssue()), { gender: Gender.FEMALE })).toBe(
      'Работала над задачей «Issue 12»',
    );
  });

  it('names a tag by itself and leaves a push to many branches without a title', () => {
    expect(
      describeLine(
        pushLine({
          ref: 'v1.4.0',
          refType: SourceRefType.TAG,
          events: [
            refEvent(at(11), SourceEventAction.PUSHED_NEW, {
              refType: SourceRefType.TAG,
              ref: 'v1.4.0',
            }),
          ],
        }),
      ),
    ).toBe('Выпустил версию «v1.4.0»');
    expect(
      describeLine(
        pushLine({
          ref: null,
          events: [
            refEvent(at(11), SourceEventAction.PUSHED_TO, {
              ref: null,
              refCount: 5,
              commitCount: 0,
            }),
          ],
        }),
      ),
    ).toBe('Отправил изменения в 5 веток');
  });

  it('names the sprint, the milestone and the date in the language of the report', () => {
    expect(describeLine(issueLine(planned(12)))).toBe(
      'Взял задачу в спринт 5–18 ноября «Issue 12»',
    );
    expect(describeLine(issueLine(planned(12)), { language: Language.EN })).toBe(
      'Added the task to sprint 5\u2009–\u200918 November “Issue 12”',
    );
    expect(
      describeLine(
        issueLine(
          createIssue({
            startOfDay: { ...createIssue().startOfDay, milestone: '17.4' },
            facts: [fact(SourceActionKind.MILESTONE_SET, at(10), { value: '17.5' })],
          }),
        ),
        { gender: Gender.FEMALE },
      ),
    ).toBe('Перенесла задачу в веху 17.5 «Issue 12»');
    expect(
      describeLine(
        issueLine(
          createIssue({
            facts: [fact(SourceActionKind.DUE_DATE_SET, at(10), { value: '2026-11-20' })],
          }),
        ),
      ),
    ).toBe('Назначил срок задачи на 20 ноября «Issue 12»');
  });

  it('names the project a task came from and counts the subtasks in the right form', () => {
    expect(
      describeLine(
        issueLine(
          createIssue({
            facts: [fact(SourceActionKind.MOVED_IN, at(10), { value: 'team/old#7' })],
          }),
        ),
      ),
    ).toBe('Перенёс задачу из проекта team/old «Issue 12»');
    const decomposed = (count: number) =>
      issueLine(
        createIssue({
          facts: Array.from({ length: count }, (_, index) =>
            fact(SourceActionKind.CHILD_ADDED, at(10, index)),
          ),
        }),
      );
    expect(describeLine(decomposed(1))).toBe('Декомпозировал задачу на 1 подзадачу «Issue 12»');
    expect(describeLine(decomposed(3))).toBe('Декомпозировал задачу на 3 подзадачи «Issue 12»');
    expect(describeLine(decomposed(5), { language: Language.EN })).toBe(
      'Broke the task down into 5 subtasks “Issue 12”',
    );
  });

  it('phrases a summary with the value all its lines share', () => {
    expect(summarize([planned(1), planned(2), planned(3)])).toEqual([
      'Взял 3 задачи в спринт 5–18 ноября: #1, #2, #3',
    ]);
    expect(
      summarize(
        [
          planned(1),
          planned(2),
          planned(3, [fact(SourceActionKind.ITERATION_SET, at(10), { value: 'Sprint 9' })]),
          planned(4),
          planned(5),
        ],
        { gender: Gender.FEMALE },
      ),
    ).toEqual(['Взяла 5 задач в спринт: #1, #2, #3, #4, #5']);
    expect(summarize([planned(1), planned(2), planned(3)], { language: Language.EN })).toEqual([
      'Added 3 tasks to sprint 5\u2009–\u200918 November: #1, #2, #3',
    ]);
  });

  it('sums up dependency work across projects and shortens a long list', () => {
    const projects = Array.from({ length: 12 }, (_, index) => ({
      id: index + 1,
      name: `project-${index + 1}`,
      path: '',
      webUrl: '',
    }));
    const service = createService();
    const results = service.classify(
      {
        projects,
        issues: [],
        standaloneMergeRequests: projects.map(({ id }) =>
          createMergeRequest({
            projectId: id,
            iid: id,
            title: `Update packages ${id}`,
            sourceBranch: 'renovate/packages',
            events: [pushEvent(at(11))],
          }),
        ),
        standalonePushes: [],
        standaloneEvents: [],
      },
      { username: ME, role: JobRole.DEVELOPER },
      createIndex(),
    );
    const [summary] = service.summarize(results, projects);
    const phraseService = new PhraseService();

    expect(
      phraseService.summarize(summary, Gender.FEMALE, new I18nService().getLocale(Language.RU)),
    ).toBe(
      'Работала над обновлением зависимостей в 12 проектах: project-1, project-2, project-3, ' +
        'project-4, project-5, project-6, project-7, project-8, project-9, project-10 и ещё 2',
    );
    expect(
      phraseService.summarize(
        { ...summary, projects: ['project-1', 'project-2', 'project-3'] },
        Gender.MALE,
        new I18nService().getLocale(Language.EN),
      ),
    ).toBe('Worked on dependency updates in 3 projects: project-1, project-2, project-3');
  });

  it('says what was approved and merged in a dependency update, alone and in several projects', () => {
    const projects = [1, 2, 3].map((id) => ({ id, name: `project-${id}`, path: '', webUrl: '' }));
    const update = (projectId: number) =>
      othersMergeRequest({
        projectId,
        iid: projectId,
        title: `chore(deps): update packages ${projectId}`,
        sourceBranch: 'renovate/packages',
        facts: [fact(SourceActionKind.APPROVED, at(14)), fact(SourceActionKind.MERGED, at(15))],
      });
    const service = createService();
    const results = service.classify(
      {
        projects,
        issues: [],
        standaloneMergeRequests: projects.map(({ id }) => update(id)),
        standalonePushes: [],
        standaloneEvents: [],
      },
      { username: ME, role: JobRole.DEVELOPER },
      createIndex(),
    );
    const [summary] = service.summarize(results, projects);

    expect(describeLine(mergeRequestLine(update(1)))).toBe(
      'Одобрил и влил обновление зависимостей «chore(deps): update packages 1»',
    );
    expect(
      new PhraseService().summarize(
        summary,
        Gender.FEMALE,
        new I18nService().getLocale(Language.RU),
      ),
    ).toBe(
      'Одобрила и влила обновление зависимостей в 3 проектах: project-1, project-2, project-3',
    );
  });

  it('sums up the same branch started in several projects with its name', () => {
    const projects = [1, 2, 3].map((id) => ({
      id,
      name: `project-${id}`,
      path: '',
      webUrl: '',
    }));
    const service = createService();
    const results = service.classify(
      {
        projects,
        issues: [],
        standaloneMergeRequests: [],
        standalonePushes: projects.map(({ id }) => ({
          projectId: id,
          ref: 'restore-dev',
          refType: SourceRefType.BRANCH,
          mainBranch: false,
          webUrl: null,
          events: [refEvent(at(11), SourceEventAction.PUSHED_NEW)],
        })),
        standaloneEvents: [],
      },
      { username: ME, role: JobRole.DEVELOPER },
      createIndex(),
    );
    const [summary] = service.summarize(results, projects);

    expect(
      new PhraseService().summarize(summary, Gender.MALE, new I18nService().getLocale(Language.RU)),
    ).toBe('Начал реализацию «restore-dev» в 3 проектах: project-1, project-2, project-3');
  });

  it('sums up deleted branches with different names in several projects without a name', () => {
    const projects = [1, 2, 3].map((id) => ({
      id,
      name: `project-${id}`,
      path: '',
      webUrl: '',
    }));
    const service = createService();
    const results = service.classify(
      {
        projects,
        issues: [],
        standaloneMergeRequests: [],
        standalonePushes: projects.map(({ id }) => ({
          projectId: id,
          ref: `restore-dev-${id}`,
          refType: SourceRefType.BRANCH,
          mainBranch: false,
          webUrl: null,
          events: [refEvent(at(11), SourceEventAction.DELETED)],
        })),
        standaloneEvents: [],
      },
      { username: ME, role: JobRole.DEVELOPER },
      createIndex(),
    );
    const [summary] = service.summarize(results, projects);

    expect(
      new PhraseService().summarize(summary, Gender.MALE, new I18nService().getLocale(Language.RU)),
    ).toBe('Удалил ветки в 3 проектах: project-1, project-2, project-3');
  });

  it('sums up the assignees set in several tasks', () => {
    const assigned = (iid: number, ...facts: ReturnType<typeof fact>[]) =>
      createIssue({
        iid,
        facts: [fact(SourceActionKind.ASSIGNED, at(10), { users: ['dev.other'] }), ...facts],
      });
    const handedOver = [1, 2, 3].map((iid) =>
      assigned(iid, fact(SourceActionKind.UNASSIGNED, at(10), { users: [ME] })),
    );

    expect(summarize([assigned(1), assigned(2), assigned(3)], { gender: Gender.FEMALE })).toEqual([
      'Передала в работу 3 задачи: #1, #2, #3',
    ]);
    expect(summarize(handedOver)).toEqual(['Передал коллегам 3 задачи: #1, #2, #3']);
    expect(summarize(handedOver, { language: Language.EN })).toEqual([
      'Handed 3 tasks over to colleagues: #1, #2, #3',
    ]);
  });

  it('says who the task went to', () => {
    const line = (...facts: ReturnType<typeof fact>[]) => issueLine(createIssue({ facts }));
    const add = (users: string[]) => fact(SourceActionKind.ASSIGNED, at(10), { users });
    const remove = (users: string[]) => fact(SourceActionKind.UNASSIGNED, at(10), { users });

    expect(
      [
        line(add([ME])),
        line(add(['dev.other'])),
        line(remove([ME]), add(['dev.other'])),
        line(remove(['dev.third']), add(['dev.other'])),
        line(remove([ME])),
        line(remove(['dev.other'])),
      ].map((item) => describeLine(item, { gender: Gender.FEMALE })),
    ).toEqual([
      'Взяла задачу «Issue 12»',
      'Передала задачу в работу «Issue 12»',
      'Передала задачу коллеге «Issue 12»',
      'Переназначила задачу «Issue 12»',
      'Сняла себя с задачи «Issue 12»',
      'Сняла исполнителя «Issue 12»',
    ]);
    expect(describeLine(line(add([ME])), { language: Language.EN })).toBe(
      'Picked up the task “Issue 12”',
    );
  });

  it('sums up the priorities set and changed in several tasks', () => {
    const prioritized = (iid: number, start: string[] = []) =>
      createIssue({
        iid,
        labels: ['priority::high'],
        startOfDay: { ...createIssue().startOfDay, labels: start },
        facts: [fact(SourceActionKind.LABEL_ADDED, at(10), { value: 'priority::high' })],
      });
    const lowered = [1, 2, 3].map((iid) => prioritized(iid, ['priority::critical']));
    const raised = [1, 2, 3].map((iid) => prioritized(iid, ['priority::low']));

    expect(summarize([prioritized(1), prioritized(2), prioritized(3)])).toEqual([
      'Назначил приоритет 3 задачам: #1, #2, #3',
    ]);
    expect(summarize(lowered, { gender: Gender.FEMALE })).toEqual([
      'Понизила приоритет у 3 задач: #1, #2, #3',
    ]);
    expect(summarize(raised)).toEqual(['Повысил приоритет у 3 задач: #1, #2, #3']);
    expect(summarize(raised, { language: Language.EN })).toEqual([
      'Raised the priority of 3 tasks: #1, #2, #3',
    ]);
    expect(describeLine(issueLine(prioritized(12)), { role: JobRole.PROJECT_MANAGER })).toBe(
      'Назначил приоритет «Issue 12»',
    );
  });

  it('sums up the labels changed in several tasks', () => {
    const labelled = [1, 2, 3].map((iid) =>
      createIssue({
        iid,
        facts: [fact(SourceActionKind.LABEL_ADDED, at(10, iid), { value: 'team::web' })],
      }),
    );

    expect(summarize(labelled, { gender: Gender.FEMALE })).toEqual([
      'Обновила лейблы у 3 задач: #1, #2, #3',
    ]);
    expect(summarize(labelled, { language: Language.EN })).toEqual([
      'Updated the labels of 3 tasks: #1, #2, #3',
    ]);
  });

  it('sets a critical priority or raises a priority to critical', () => {
    const critical = (start: string[]) =>
      issueLine(
        createIssue({
          labels: ['priority::critical'],
          startOfDay: { ...createIssue().startOfDay, labels: start },
          facts: [fact(SourceActionKind.LABEL_ADDED, at(10), { value: 'priority::critical' })],
        }),
      );

    expect(describeLine(critical([]))).toBe('Назначил критический приоритет «Issue 12»');
    expect(describeLine(critical(['priority::high']), { gender: Gender.FEMALE })).toBe(
      'Повысила приоритет до критического «Issue 12»',
    );
  });

  it('says how much of the task description was written and after what', () => {
    const edited = (
      change: { before: number; added: number; removed: number },
      ...facts: ReturnType<typeof fact>[]
    ) =>
      issueLine(
        createIssue({
          facts: [fact(SourceActionKind.DESCRIPTION_CHANGED, at(10), { change }), ...facts],
        }),
      );
    const analyst = { role: JobRole.SYSTEM_ANALYST, gender: Gender.FEMALE };

    expect(
      [
        edited({ before: 0, added: 600, removed: 0 }),
        edited({ before: 900, added: 450, removed: 50 }),
        edited({ before: 2000, added: 200, removed: 1400 }),
        edited({ before: 1600, added: 5, removed: 0 }),
        issueLine(createIssue({ facts: [fact(SourceActionKind.DESCRIPTION_CHANGED, at(10))] })),
      ].map((line) => describeLine(line, analyst)),
    ).toEqual([
      'Описала задачу «Issue 12»',
      'Дополнила описание задачи «Issue 12»',
      'Переработала описание задачи «Issue 12»',
      'Поправила описание задачи «Issue 12»',
      'Обновила описание задачи «Issue 12»',
    ]);
    expect(
      describeLine(
        edited(
          { before: 900, added: 450, removed: 50 },
          otherFact(SourceActionKind.COMMENTED, at(9)),
        ),
        analyst,
      ),
    ).toBe('Дополнила описание задачи по итогам обсуждения «Issue 12»');
    expect(
      describeLine(
        edited(
          { before: 0, added: 600, removed: 0 },
          fact(SourceActionKind.LABEL_ADDED, at(11), { value: 'status::todo' }),
        ),
        analyst,
      ),
    ).toBe('Описала задачу и взяла в план «Issue 12»');
    expect(
      describeLine(
        edited(
          { before: 0, added: 600, removed: 0 },
          fact(SourceActionKind.LABEL_ADDED, at(11), { value: 'status::doing' }),
        ),
        { role: JobRole.PROJECT_MANAGER, language: Language.EN },
      ),
    ).toBe('Described the task and handed it over for development “Issue 12”');
  });

  it('keeps small description edits apart from planning', () => {
    const line = issueLine(
      createIssue({
        facts: [
          fact(SourceActionKind.DESCRIPTION_CHANGED, at(10), {
            change: { before: 1600, added: 5, removed: 0 },
          }),
          fact(SourceActionKind.LABEL_ADDED, at(11), { value: 'status::todo' }),
        ],
      }),
    );

    expect(describeLine(line, { role: JobRole.SYSTEM_ANALYST })).toBe(
      'Взял задачу в план спринта «Issue 12»',
    );
  });

  it('names an update of the branch, a task kind, a removed reviewer and a talk in a task waiting for details', () => {
    const merge = refEvent(at(11), SourceEventAction.PUSHED_TO, {
      commitCount: 39,
      commits: [
        { id: 'm1', title: "Merge branch 'main' into 12-login", merge: true, copied: false },
      ],
    });

    expect(
      describeLine(
        issueLine(
          createIssue({
            labels: ['status::review'],
            mergeRequests: [createMergeRequest({ events: [merge] })],
          }),
        ),
      ),
    ).toBe('Обновил ветку «Issue 12» · задача на ревью');
    expect(
      describeLine(
        issueLine(
          createIssue({
            facts: [fact(SourceActionKind.LABEL_ADDED, at(10), { value: 'type::feature' })],
          }),
        ),
        { gender: Gender.FEMALE },
      ),
    ).toBe('Указала тип задачи «Issue 12»');
    expect(
      describeLine({
        issue: null,
        event: null,
        pushes: [],
        mergeRequests: [
          othersMergeRequest({
            facts: [
              fact(SourceActionKind.REVIEW_REQUEST_REMOVED, at(10), { users: ['dev.other'] }),
            ],
          }),
        ],
      }),
    ).toBe('Снял ревьюера «Merge request 5»');
    expect(
      describeLine(
        issueLine(
          createIssue({
            labels: ['status::need information'],
            facts: [fact(SourceActionKind.COMMENTED, at(10))],
          }),
        ),
        { role: JobRole.PROJECT_MANAGER },
      ),
    ).toBe('Обсудил детали задачи «Issue 12» · задача ждёт уточнений');
  });

  it('names comments on documentation, a created project, designs and linked merge requests', () => {
    const event = (targetType: SourceTargetType, title: string, actionName: SourceEventAction) => ({
      issue: null,
      mergeRequests: [],
      pushes: [],
      event: {
        projectId: 1,
        targetType,
        title,
        webUrl: null,
        events: [
          {
            id: 1,
            projectId: 1,
            actionName,
            targetType: null,
            targetTitle: title,
            createdAt: at(10),
          },
        ],
      },
    });
    const designs = (kind: SourceActionKind, opened = false) =>
      issueLine(
        createIssue({
          facts: [...(opened ? [fact(SourceActionKind.OPENED, at(9))] : []), fact(kind, at(10))],
        }),
      );
    const linked = (value: string) =>
      mergeRequestLine(
        createMergeRequest({ facts: [fact(SourceActionKind.LINKED, at(10), { value })] }),
      );

    expect(
      describeLine(event(SourceTargetType.WIKI_PAGE, 'Runbook', SourceEventAction.COMMENTED), {
        gender: Gender.FEMALE,
      }),
    ).toBe('Прокомментировала страницу документации «Runbook»');
    expect(
      describeLine(event(SourceTargetType.PROJECT, 'inference', SourceEventAction.CREATED), {
        language: Language.EN,
      }),
    ).toBe('Created the project “inference”');
    expect(describeLine(designs(SourceActionKind.DESIGNS_ADDED))).toBe('Добавил макеты «Issue 12»');
    expect(describeLine(designs(SourceActionKind.DESIGNS_UPDATED))).toBe(
      'Обновил макеты «Issue 12»',
    );
    expect(
      describeLine(designs(SourceActionKind.DESIGNS_ADDED, true), { role: JobRole.SYSTEM_ANALYST }),
    ).toBe('Создал задачу и добавил макеты «Issue 12»');
    expect(describeLine(linked('blocked by'))).toBe(
      'Отметил блокирующий мердж-реквест «Merge request 5»',
    );
    expect(describeLine(linked('blocking'), { language: Language.EN })).toBe(
      'Linked merge requests “Merge request 5”',
    );
  });
});
