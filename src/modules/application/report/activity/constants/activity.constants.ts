import { ActivityAction, ActivityDetail, ActivityRule } from '../types/activity.enums';

export const ACTIVITY_SUMMARY_ACTIONS = new Set<ActivityAction>([
  ActivityAction.PLANNED,
  ActivityAction.ESTIMATED,
  ActivityAction.PRIORITIZED,
  ActivityAction.ASSIGNED,
  ActivityAction.MOVED,
]);

export const ACTIVITY_SUMMARY_DEPENDENCY_DETAILS = new Set<ActivityDetail>([
  ActivityDetail.DEPENDENCIES,
  ActivityDetail.WITH_APPROVAL,
]);

export const ACTIVITY_SUMMARY_MIN_LINES = 3;

export const ACTIVITY_SUMMARY_MIN_PROJECTS = 2;

export const ACTIVITY_SUMMARY_ACROSS_KEY = '*';

export const ACTIVITY_EXCLUDING_RULES = new Set<ActivityRule>([
  ActivityRule.MOVED_AWAY,
  ActivityRule.RECIPROCAL_LINK,
  ActivityRule.IGNORED_NAME,
]);

export const ACTIVITY_MANY_COMMENTS = 3;

export const ACTIVITY_DESCRIPTION_SMALL = 30;

export const ACTIVITY_DESCRIPTION_WRITTEN_BEFORE = 100;

export const ACTIVITY_DESCRIPTION_REWORK = 300;

export const ACTIVITY_PASSED_SKIPPED_DETAILS = new Set<ActivityDetail>([
  ActivityDetail.TESTED,
  ActivityDetail.AFTER_APPROVAL,
  ActivityDetail.AFTER_REVIEW,
]);
