import { SourceRefType } from '../../types/source.enums';

export const GITLAB_SOURCE_REF_PATHS: Record<SourceRefType, string> = {
  [SourceRefType.BRANCH]: '/-/commits/',
  [SourceRefType.TAG]: '/-/tags/',
};

export const GITLAB_SOURCE_REF_LIST_PATHS: Record<SourceRefType, string> = {
  [SourceRefType.BRANCH]: '/-/branches',
  [SourceRefType.TAG]: '/-/tags',
};

export const GITLAB_SOURCE_WIKIS_PATH = '/-/wikis/';

export const GITLAB_SOURCE_MILESTONES_PATH = '/-/milestones/';

export const GITLAB_SOURCE_URL_PATH_SEPARATOR = '/';

export const GITLAB_SOURCE_URL_PARENTHESES = /[()]/g;
