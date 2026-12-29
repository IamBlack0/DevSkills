import * as p from '@clack/prompts';
import pc from 'picocolors';
import {
  getTargetPaths,
  relativePath,
  INSTALL_TARGETS,
  UNIVERSAL_FOLDER,
  resolveBase,
  type Scope,
} from './installer.js';
import { type Lang, t } from './i18n.js';

export const NONE_ID = '__none__';

export type MenuResult = 'back' | 'exit';

export function showUniversalInfo(lang: Lang): void {
  const i18n = t(lang);
  p.note(
    `${pc.bold(i18n.universal_note(UNIVERSAL_FOLDER))}\n${pc.dim(i18n.universal_agents())}`,
    i18n.universal_title
  );
  p.log.info(i18n.ctrl_navigate);
  p.log.info(i18n.ctrl_space);
  p.log.info(i18n.ctrl_a);
  p.log.info(i18n.ctrl_enter);
}

export function buildSummaryNote(
  skillId: string,
  clientIds: string[],
  scope: Scope,
  lang: Lang
): string {
  const i18n = t(lang);
  const base = resolveBase(scope);
  const paths = getTargetPaths(skillId, clientIds, base);

  const lines: string[] = [relativePath(paths[0])];
  if (clientIds.length > 0) {
    const labels = clientIds.map(id => INSTALL_TARGETS.find(x => x.id === id)?.id ?? id);
    const copyLine = i18n.summary_copy_to(labels);
    if (copyLine) lines.push(`  ${copyLine}`);
    for (const path of paths.slice(1)) lines.push(`  ${relativePath(path)}`);
  }
  return lines.join('\n');
}

export function renderSecurityNote(lang: Lang, source?: string): void {
  const i18n = t(lang);
  const sourceInfo = source ? `\n${i18n.source_label}: ${source}` : '';
  p.note(i18n.security_msg + sourceInfo, i18n.security_title);
}

export function printInstallSummary(paths: string[], lang: Lang): void {
  const i18n = t(lang);
  const finalSummary = paths.map(f => `  ${relativePath(f)}`).join('\n');
  p.note(finalSummary, i18n.install_summary(paths.length));
}

/** Interactive client picker. Returns null when the user cancels. */
export async function promptClients(lang: Lang): Promise<string[] | null> {
  const i18n = t(lang);
  const clients = await p.multiselect({
    message: i18n.install_also,
    options: [
      { value: NONE_ID, label: i18n.install_none },
      ...INSTALL_TARGETS.map(tgt => ({ value: tgt.id, label: tgt.label })),
    ],
    required: false,
  });
  if (p.isCancel(clients)) return null;
  return (clients as string[]).filter(c => c !== NONE_ID);
}

/** Interactive scope picker. Returns null when the user cancels. */
export async function promptScope(lang: Lang): Promise<Scope | null> {
  const i18n = t(lang);
  const scope = await p.select({
    message: i18n.scope_q,
    options: [
      { value: 'project' as Scope, label: i18n.scope_project, hint: i18n.scope_project_hint },
      { value: 'global' as Scope, label: i18n.scope_global, hint: i18n.scope_global_hint },
    ],
  });
  if (p.isCancel(scope)) return null;
  return scope as Scope;
}

/** Validate and deduplicate client ids passed via --client. */
export function validateClientIds(
  ids: string[],
  lang: Lang
): { ids: string[]; errors: string[] } {
  const i18n = t(lang);
  const available = INSTALL_TARGETS.map(tgt => tgt.id).join(', ');
  const errors: string[] = [];
  const valid: string[] = [];

  for (const id of ids) {
    if (!INSTALL_TARGETS.some(tgt => tgt.id === id)) {
      errors.push(i18n.unknown_client(id, available));
    } else if (!valid.includes(id)) {
      valid.push(id);
    }
  }

  return { ids: valid, errors };
}
