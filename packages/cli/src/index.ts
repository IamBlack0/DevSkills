#!/usr/bin/env node
import * as p from '@clack/prompts';
import pc from 'picocolors';
import { showSkillsMenu } from './menus/skills.js';
import { showMcpsMenu } from './menus/mcps.js';
import { runAddCommand } from './commands/add.js';
import { runInstallCommand } from './commands/install.js';
import { runListCommand } from './commands/list.js';
import { runRemoveCommand } from './commands/remove.js';
import { getTechnologies, getMCPs } from './utils/catalog.js';
import { detectLang, helpText, t, type Lang } from './utils/i18n.js';
import { parseArgs, type ParsedArgs } from './utils/args.js';
import { exit } from './utils/exit.js';
import { getVersion } from './utils/version.js';

const BANNER = `
 ██████╗ ███████╗██╗   ██╗███████╗██╗  ██╗██╗██╗     ██╗     ███████╗
 ██╔══██╗██╔════╝██║   ██║██╔════╝██║ ██╔╝██║██║     ██║     ██╔════╝
 ██║  ██║█████╗  ██║   ██║███████╗█████╔╝ ██║██║     ██║     ███████╗
 ██║  ██║██╔══╝  ╚██╗ ██╔╝╚════██║██╔═██╗ ██║██║     ██║     ╚════██║
 ██████╔╝███████╗ ╚████╔╝ ███████║██║  ██╗██║███████╗███████╗███████║
 ╚═════╝ ╚══════╝  ╚═══╝  ╚══════╝╚═╝  ╚═╝╚═╝╚══════╝╚══════╝╚══════╝`;

function resolveLang(value: string | undefined): Lang {
  return value === 'es' || value === 'en' ? value : detectLang();
}

async function runInteractive(lang: Lang): Promise<void> {
  const i18n = t(lang);

  console.clear();
  console.log(pc.cyan(BANNER));
  console.log('');
  console.log(pc.dim(`  Skills & MCPs para desarrolladores de agentes IA  v${getVersion()}`));
  console.log(pc.dim('  github.com/IamBlack0/devskills'));
  console.log('');
  console.log(pc.dim(`  ${i18n.langDetected}`));
  console.log('');

  const techs = getTechnologies();
  const mcps = getMCPs();
  const totalSkills = techs.reduce((a, tech) => a + tech.skillCount, 0);

  p.intro(pc.dim(`${totalSkills} skills  ·  ${mcps.length} MCPs`));

  while (true) {
    const section = await p.select({
      message: i18n.what_do,
      options: [
        {
          value: 'skills',
          label: i18n.explore_skills,
          hint: i18n.skills_hint(totalSkills),
        },
        {
          value: 'mcps',
          label: i18n.explore_mcps,
          hint: i18n.mcps_hint(mcps.length),
        },
        {
          value: 'exit',
          label: i18n.exit,
        },
      ],
    });

    if (p.isCancel(section) || section === 'exit') break;

    const result = section === 'skills'
      ? await showSkillsMenu(lang)
      : await showMcpsMenu(lang);

    if (result === 'exit') break;
  }

  p.outro(pc.dim(i18n.goodbye));
}

async function main(): Promise<void> {
  let parsed: ParsedArgs;
  try {
    parsed = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(String(err instanceof Error ? err.message : err));
    exit(1);
  }

  const lang = resolveLang(parsed.values.lang);
  const i18n = t(lang);

  if (parsed.flags.has('version')) {
    console.log(getVersion());
    return;
  }

  if (parsed.flags.has('help')) {
    console.log(helpText(lang));
    return;
  }

  const [command, ...rest] = parsed.positional;

  switch (command) {
    case 'add':
      await runAddCommand(rest, parsed, lang);
      return;
    case 'install':
      await runInstallCommand(rest, parsed, lang);
      return;
    case 'list':
      await runListCommand(parsed, lang);
      return;
    case 'remove':
      await runRemoveCommand(rest, parsed, lang);
      return;
    case undefined:
      if (!process.stdin.isTTY) {
        p.log.error(i18n.interactive_requires_tty);
        exit(1);
      }
      await runInteractive(lang);
      return;
    default:
      p.log.error(`Unknown command: ${command}\n`);
      console.error(helpText(lang));
      exit(1);
  }
}

main().catch(err => {
  console.error(err);
  exit(1);
});
