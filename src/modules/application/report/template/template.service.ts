import { Injectable } from '@nestjs/common';
import { and, eq, isNull, or, type SQL } from 'drizzle-orm';
import { Liquid } from 'liquidjs';
import { getErrorMessage } from 'src/common/utils/error.util';
import { escapeMarkdown } from 'src/common/utils/markdown.util';
import {
  TEMPLATE_LINK_FILTER,
  TEMPLATE_MEMORY_LIMIT,
  TEMPLATE_PARSE_LIMIT,
  TEMPLATE_RENDER_LIMIT_MS,
  TEMPLATE_OUTPUT_MAX_LENGTH,
  TEMPLATE_STANDARD,
} from './constants/template.constants';
import { TemplateMessages } from './constants/template.messages';
import type {
  ReportContext,
  ReportTemplate,
  ReportTemplateInsert,
  ReportTemplateUpdate,
} from './types/template.interface';
import { TemplateRepository } from './template.repository';
import { reportTemplates } from './template.schema';

@Injectable()
export class TemplateService {
  private readonly liquid = new Liquid({
    templates: {},
    ownPropertyOnly: true,
    strictFilters: true,
    parseLimit: TEMPLATE_PARSE_LIMIT,
    renderLimit: TEMPLATE_RENDER_LIMIT_MS,
    memoryLimit: TEMPLATE_MEMORY_LIMIT,
    outputEscape: (value: unknown) => escapeMarkdown(this.toText(value)),
  });

  constructor(private readonly templateRepository: TemplateRepository) {
    this.liquid.registerFilter(TEMPLATE_LINK_FILTER, {
      handler: (text: unknown, url: unknown) => this.toLink(text, url),
      raw: true,
    });
  }

  find(filter?: SQL) {
    return this.templateRepository.find(filter);
  }

  findOne(filter: SQL) {
    return this.templateRepository.findOne(filter);
  }

  create(values: ReportTemplateInsert) {
    return this.templateRepository.create(values);
  }

  updateOne(filter: SQL, values: ReportTemplateUpdate) {
    return this.templateRepository.updateOne(filter, values);
  }

  deleteOne(filter: SQL) {
    return this.templateRepository.deleteOne(filter);
  }

  findById(id: string) {
    return this.findOne(eq(reportTemplates.id, id));
  }

  findAvailable(userId: string) {
    return this.find(or(isNull(reportTemplates.ownerId), eq(reportTemplates.ownerId, userId)));
  }

  findShared() {
    return this.find(isNull(reportTemplates.ownerId));
  }

  findSharedById(id: string) {
    return this.findOne(and(eq(reportTemplates.id, id), isNull(reportTemplates.ownerId))!);
  }

  deleteShared(id: string) {
    return this.deleteOne(and(eq(reportTemplates.id, id), isNull(reportTemplates.ownerId))!);
  }

  findOwn(userId: string) {
    return this.find(eq(reportTemplates.ownerId, userId));
  }

  deleteOwn(id: string, userId: string) {
    return this.deleteOne(and(eq(reportTemplates.id, id), eq(reportTemplates.ownerId, userId))!);
  }

  share(id: string, userId: string) {
    return this.updateOne(and(eq(reportTemplates.id, id), eq(reportTemplates.ownerId, userId))!, {
      ownerId: null,
    });
  }

  rename(id: string, name: string) {
    return this.updateOne(eq(reportTemplates.id, id), { name });
  }

  replaceBody(id: string, body: string) {
    return this.updateOne(eq(reportTemplates.id, id), { body });
  }

  isAvailable(template: ReportTemplate, userId: string) {
    return template.ownerId === null || template.ownerId === userId;
  }

  check(body: string) {
    try {
      this.liquid.parse(body);
      return null;
    } catch (error) {
      return getErrorMessage(error);
    }
  }

  async render(source: string, context: ReportContext) {
    const output = await this.renderSource(source, context);
    if (output.length > TEMPLATE_OUTPUT_MAX_LENGTH) {
      throw new Error(`${TemplateMessages.OUTPUT_TOO_LONG}: ${TEMPLATE_OUTPUT_MAX_LENGTH}`);
    }
    return output;
  }

  renderStandard(context: ReportContext) {
    return this.renderSource(TEMPLATE_STANDARD, context);
  }

  private renderSource(source: string, context: ReportContext) {
    return this.liquid.parseAndRender(source, { context }) as Promise<string>;
  }

  private toLink(text: unknown, url: unknown) {
    const content = escapeMarkdown(this.toText(text));
    return content && typeof url === 'string' && url ? `[${content}](${url})` : content;
  }

  private toText(value: unknown): string {
    if (typeof value === 'string') {
      return value;
    }
    if (typeof value === 'number' || typeof value === 'boolean') {
      return String(value);
    }
    return Array.isArray(value) ? value.map((item) => this.toText(item)).join('') : '';
  }
}
