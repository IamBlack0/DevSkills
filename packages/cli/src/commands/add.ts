import * as p from '@clack/prompts';
import pc from 'picocolors';
import { installSkill, isScope, type Scope } from '../utils/installer.js';
import {
  buildSummaryNote,
  printInstallSummary,
  promptClients,
  promptScope,
  renderSecurityNote,
  showUniversalInfo,
  validateClientIds,
} from '../utils/install-flow.js';
import {
  buildCandidates,
  fetchUrl,
  githubToRaw,
  isDirectSkillUrl,
  validateSkillContent,
  type SkillValidationError,
} from '../utils/source.js';
import { parseClientList, type ParsedArgs } from '../utils/args.js';
import { exit } from '../utils/exit.js';
import { type Lang, type T, t } from '../utils/i18n.js';

function validationMessage(reason: SkillValidationError, slug: string, i18n: T): string {
  switch (reason) {
    case 'invalid-slug': return i18n.add_invalid_slug(slug);
    case 'too-large': return i18n.add_too_large;
    case 'missing-frontmatter': return i18n.add_missing_frontmatter;
    case 'missing-title': return i18n.add_missing_title;
    case 'missing-description': return i18n.add_missing_description;
  }
}

function slugFromUrl(url: string): string | undefined {
  try {
    const u = new URL(url);
    const base = u.pathname.split('/').filter(Boolean).pop() ?? '';
    const name = base.replace(/\.md$/i, '');
    if (!name || name.toLowerCase() === 'skill') return undefined;
    return name;
  } catch {
    return undefined;
  }
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export async function runAddCommand(
  args: string[],
  opts: ParsedArgs,
  lang: Lang
): Promise<void> {
  const i18n = t(lang);
  const yes = opts.flags.has('yes');

  const urlArg = args.find(a => !a.startsWith('--'));
  const skillArg = opts.values.skill;

  if (!urlArg) {
    p.log.error(i18n.add_usage);
    p.log.info(i18n.add_example);
    exit(1);
  }

  const direct = isDirectSkillUrl(urlArg);
  if (!skillArg && !direct) {
    p.log.error(i18n.add_specify);
    exit(1);
  }

  let content: string | null = null;

  if (direct) {
    const rawUrl = githubToRaw(urlArg);
    p.log.step(i18n.add_fetching(rawUrl));
    content = await fetchUrl(rawUrl);
  } else {
    const candidates = buildCandidates(urlArg, skillArg!);
    p.log.step(i18n.add_searching(skillArg!, urlArg));
    for (const url of candidates) {
      content = await fetchUrl(url);
      if (content) break;
    }
  }

  if (!content) {
    p.log.error(i18n.add_not_found(skillArg ?? urlArg));
    p.log.info(i18n.add_try_direct);
    exit(1);
  }

  // Determine slug: explicit --skill wins, otherwise derive from URL/frontmatter.
  let slug: string | undefined = skillArg ?? slugFromUrl(urlArg);
  if (!slug) {
    const nameMatch = content.match(/^(?:name|title):\s*["']?([^"'\n]+)["']?/m);
    slug = nameMatch ? slugify(nameMatch[1]) : undefined;
  }
  if (!slug) {
    p.log.error(i18n.add_invalid_slug(skillArg ?? ''));
    exit(1);
  }

  const validation = validateSkillContent(content, slug);
  if (!validation.ok) {
    p.log.error(validationMessage(validation.reason, slug, i18n));
    exit(1);
  }

  // Resolve options from flags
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

  console.log('');
  console.log(`  ${pc.bold(validation.title)}`);
  if (validation.description) {
    const short = validation.description.length > 80
      ? validation.description.slice(0, 80) + '...'
      : validation.description;
    console.log(`  ${pc.dim(short)}`);
  }
  console.log(`  ${pc.dim(`${i18n.source_label}: ${urlArg}`)}`);
  console.log('');

  if (!yes) {
    if (!process.stdin.isTTY) {
      p.log.error(i18n.yes_required);
      exit(1);
    }

    showUniversalInfo(lang);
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

    const summaryText = buildSummaryNote(slug, selectedClientIds, scope, lang);
    p.note(summaryText, i18n.summary_title);
    renderSecurityNote(lang, validation.source ?? urlArg);

    const proceed = await p.confirm({ message: i18n.proceed, initialValue: true });
    if (p.isCancel(proceed)) {
      p.cancel(i18n.cancelled);
      return;
    }
    if (!proceed) {
      p.cancel(i18n.cancelled);
      return;
    }
  } else {
    p.note(buildSummaryNote(slug, selectedClientIds, scope, lang), i18n.summary_title);
  }

  const spin = p.spinner();
  spin.start(i18n.installing);
  try {
    const installed = await installSkill(slug, content, selectedClientIds, scope, {
      source: validation.source ?? urlArg,
    });
    spin.stop(i18n.done_installing);
    printInstallSummary(installed, lang);
  } catch (err) {
    spin.stop(i18n.err_install);
    p.log.error(String(err));
    exit(1);
  }
}
