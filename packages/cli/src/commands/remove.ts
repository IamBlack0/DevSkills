import * as p from '@clack/prompts';
import { isScope, readLockFile, removeSkill, type Scope } from '../utils/installer.js';
import type { ParsedArgs } from '../utils/args.js';
import { exit } from '../utils/exit.js';
import { type Lang, t } from '../utils/i18n.js';

export async function runRemoveCommand(
  args: string[],
  opts: ParsedArgs,
  lang: Lang
): Promise<void> {
  const i18n = t(lang);
  const yes = opts.flags.has('yes');

  const id = args[0];
  if (!id) {
    p.log.error(i18n.remove_usage);
    exit(1);
  }

  let scope: Scope = 'project';
  if (opts.values.scope !== undefined) {
    if (!isScope(opts.values.scope)) {
      p.log.error(i18n.invalid_scope(opts.values.scope));
      exit(1);
    }
    scope = opts.values.scope;
  }

  const lock = await readLockFile(scope);
  if (!lock.skills[id]) {
    p.log.error(i18n.remove_not_found(id, scope));
    exit(1);
  }

  if (!yes) {
    if (!process.stdin.isTTY) {
      p.log.error(i18n.yes_required);
      exit(1);
    }
    const confirmed = await p.confirm({
      message: i18n.remove_confirm(id),
      initialValue: false,
    });
    if (p.isCancel(confirmed) || !confirmed) {
      p.cancel(i18n.cancelled);
      return;
    }
  }

  const removed = await removeSkill(id, scope);
  p.log.success(i18n.remove_done(id, removed?.length ?? 0));
}
