import * as p from '@clack/prompts';
import { findCatalogSkills } from '../utils/catalog.js';
import { installSkill, isScope, type Scope } from '../utils/installer.js';
import { renderSkillCard } from '../utils/render.js';
import {
  buildSummaryNote,
  printInstallSummary,
  promptClients,
  promptScope,
  renderSecurityNote,
  validateClientIds,
} from '../utils/install-flow.js';
import { parseClientList, type ParsedArgs } from '../utils/args.js';
import { exit } from '../utils/exit.js';
import { type Lang, t } from '../utils/i18n.js';

export async function runInstallCommand(
  args: string[],
  opts: ParsedArgs,
  lang: Lang
): Promise<void> {
  const i18n = t(lang);
  const yes = opts.flags.has('yes');

  const query = args[0];
  if (!query) {
    p.log.error(i18n.install_usage);
    exit(1);
  }

  const matches = findCatalogSkills(query);
  if (matches.length === 0) {
    p.log.error(i18n.install_not_found(query));
    exit(1);
  }
  if (matches.length > 1) {
    const ids = matches.map(m => `${m.tech}/${m.id}`).join(', ');
    p.log.error(i18n.install_ambiguous(query, ids));
    exit(1);
  }
  const skill = matches[0];

  const clientIds = parseClientList(opts.values.client);
  const clientCheck = validateClientIds(clientIds, lang);
  if (clientCheck.errors.length > 0) {
    for (const msg of clientCheck.errors) p.log.error(msg);
    exit(1);
  }
  let selectedClientIds = clientCheck.ids;

  let scope: Scope = 'project';
  if (opts.values.scope !== undefined) {
    if (!isScope(opts.values.scope)) {
      p.log.error(i18n.invalid_scope(opts.values.scope));
      exit(1);
    }
    scope = opts.values.scope;
  }

  renderSkillCard(skill.title, skill.description, skill.tags);

  if (!yes) {
    if (!process.stdin.isTTY) {
      p.log.error(i18n.yes_required);
      exit(1);
    }

    const chosenClients = await promptClients(lang);
    if (chosenClients === null) {
      p.cancel(i18n.cancelled);
      return;
    }
    selectedClientIds = chosenClients;

    const chosenScope = await promptScope(lang);
    if (chosenScope === null) {
      p.cancel(i18n.cancelled);
      return;
    }
    scope = chosenScope;

    p.note(buildSummaryNote(skill.id, selectedClientIds, scope, lang), i18n.summary_title);
    renderSecurityNote(lang, skill.source);

    const proceed = await p.confirm({ message: i18n.proceed, initialValue: true });
    if (p.isCancel(proceed) || !proceed) {
      p.cancel(i18n.cancelled);
      return;
    }
  } else {
    p.note(buildSummaryNote(skill.id, selectedClientIds, scope, lang), i18n.summary_title);
  }

  const spin = p.spinner();
  spin.start(i18n.installing);
  try {
    const installed = await installSkill(skill.id, skill.content, selectedClientIds, scope, {
      source: skill.source ?? `catalog:${skill.tech}/${skill.id}`,
    });
    spin.stop(i18n.done_installing);
    printInstallSummary(installed, lang);
  } catch (err) {
    spin.stop(i18n.err_install);
    p.log.error(String(err));
    exit(1);
  }
}
