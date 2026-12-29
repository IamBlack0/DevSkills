import * as p from '@clack/prompts';
import pc from 'picocolors';
import { isScope, readLockFile, type Scope } from '../utils/installer.js';
import type { ParsedArgs } from '../utils/args.js';
import { exit } from '../utils/exit.js';
import { type Lang, t } from '../utils/i18n.js';

export async function runListCommand(opts: ParsedArgs, lang: Lang): Promise<void> {
  const i18n = t(lang);

  let scope: Scope = 'project';
  if (opts.values.scope !== undefined) {
    if (!isScope(opts.values.scope)) {
      p.log.error(i18n.invalid_scope(opts.values.scope));
      exit(1);
    }
    scope = opts.values.scope;
  }

  const lock = await readLockFile(scope);
  const entries = Object.entries(lock.skills);

  if (opts.flags.has('json')) {
    console.log(JSON.stringify({ scope, skills: lock.skills }, null, 2));
    return;
  }

  if (entries.length === 0) {
    p.log.info(i18n.list_empty);
    return;
  }

  p.log.step(i18n.list_title(scope));
  const idWidth = Math.max(i18n.list_skill.length, ...entries.map(([id]) => id.length));
  const srcWidth = Math.max(i18n.list_source.length, ...entries.map(([, e]) => e.source.length));

  console.log(
    `  ${pc.dim(i18n.list_skill.padEnd(idWidth))}  ${pc.dim(i18n.list_source.padEnd(srcWidth))}  ${pc.dim(i18n.list_installed_at)}`
  );
  for (const [id, entry] of entries) {
    const date = entry.installedAt.slice(0, 10);
    console.log(
      `  ${pc.bold(id.padEnd(idWidth))}  ${pc.dim(entry.source.padEnd(srcWidth))}  ${date}`
    );
    for (const pth of entry.paths) {
      console.log(`    ${pc.dim(pth)}`);
    }
  }
}
