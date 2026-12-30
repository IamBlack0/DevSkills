import * as p from '@clack/prompts';
import { getTechnologies, getSkillsForTech } from '../utils/catalog.js';
import { renderSkillCard } from '../utils/render.js';
import { installSkill } from '../utils/installer.js';
import {
  buildSummaryNote,
  printInstallSummary,
  promptClients,
  promptScope,
  renderSecurityNote,
  showUniversalInfo,
  type MenuResult,
} from '../utils/install-flow.js';
import { type Lang, t } from '../utils/i18n.js';

export async function showSkillsMenu(lang: Lang): Promise<MenuResult> {
  const i18n = t(lang);
  const techs = getTechnologies();

  if (techs.length === 0) {
    p.log.error(i18n.no_techs);
    return 'back';
  }

  while (true) {
    const techChoice = await p.select({
      message: i18n.select_tech,
      options: [
        ...techs.map(tech => ({
          value: tech.id,
          label: `${tech.icon}  ${tech.label}`,
          hint: `${tech.skillCount} skill${tech.skillCount !== 1 ? 's' : ''}`,
        })),
        { value: '__back__', label: i18n.back_main },
      ],
    });

    if (p.isCancel(techChoice) || techChoice === '__back__') return 'back';

    const skills = getSkillsForTech(techChoice as string);

    while (true) {
      const skillChoice = await p.select({
        message: i18n.select_skill,
        options: [
          ...skills.map(s => ({
            value: s.id,
            label: s.title,
            hint: s.description.length > 55 ? s.description.slice(0, 55) + '...' : s.description,
          })),
          { value: '__back__', label: i18n.back_techs },
        ],
      });

      if (p.isCancel(skillChoice) || skillChoice === '__back__') break;

      const skill = skills.find(s => s.id === skillChoice)!;

      renderSkillCard(skill.title, skill.description, skill.tags);

      // Step 1 — Show universal note + controls legend
      showUniversalInfo(lang);

      // Step 2 — Select additional clients (None is first option)
      const selectedClients = await promptClients(lang);
      if (selectedClients === null) {
        p.cancel(i18n.cancelled);
        return 'back';
      }

      // Step 3 — Select scope
      const selectedScope = await promptScope(lang);
      if (selectedScope === null) {
        p.cancel(i18n.cancelled);
        return 'back';
      }

      // Step 4 — Installation Summary
      const summaryText = buildSummaryNote(skill.id, selectedClients, selectedScope, lang);
      p.note(summaryText, i18n.summary_title);

      // Step 5 — Security note
      renderSecurityNote(lang, skill.source);

      // Step 6 — Confirm
      const proceed = await p.confirm({
        message: i18n.proceed,
        initialValue: true,
      });

      if (p.isCancel(proceed)) {
        p.cancel(i18n.cancelled);
        return 'back';
      }
      if (!proceed) continue;

      // Step 7 — Install
      const spin = p.spinner();
      spin.start(i18n.installing);

      let installed: string[] = [];
      try {
        installed = await installSkill(skill.id, skill.content, selectedClients, selectedScope, {
          source: skill.source ?? 'devskills-catalog',
        });
        spin.stop(i18n.done_installing);
      } catch (err) {
        spin.stop(i18n.err_install);
        p.log.error(String(err));
      }

      // Step 8 — Final summary
      if (installed.length > 0) {
        printInstallSummary(installed, lang);
      }

      // Step 9 — Next action
      const next = await p.select({
        message: i18n.what_next,
        options: [
          { value: 'another', label: i18n.another_skill },
          { value: 'back',    label: i18n.back_techs2 },
          { value: 'exit',    label: i18n.exit },
        ],
      });

      if (p.isCancel(next) || next === 'exit') {
        p.cancel(i18n.goodbye);
        return 'exit';
      }

      if (next === 'back') break;
    }
  }
}
