export interface ParsedArgs {
  /** Positional arguments (command excluded). */
  positional: string[];
  /** Flags that take a value (e.g. --skill foo, --scope=global). */
  values: Partial<Record<string, string>>;
  /** Boolean flags (--yes, --json, ...). */
  flags: Set<string>;
}

const VALUE_FLAGS = new Set(['skill', 'scope', 'client', 'lang']);

export function parseArgs(argv: string[]): ParsedArgs {
  const positional: string[] = [];
  const values: Partial<Record<string, string>> = {};
  const flags = new Set<string>();

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('-')) {
      positional.push(arg);
      continue;
    }

    const trimmed = arg.replace(/^--?/, '');
    const eq = trimmed.indexOf('=');
    const name = eq === -1 ? trimmed : trimmed.slice(0, eq);
    const inlineValue = eq === -1 ? undefined : trimmed.slice(eq + 1);

    if (VALUE_FLAGS.has(name)) {
      const value = inlineValue ?? argv[++i];
      if (value === undefined) {
        throw new Error(`Missing value for --${name}`);
      }
      values[name] = value;
    } else {
      // Short aliases
      if (name === 'y') flags.add('yes');
      else if (name === 'h') flags.add('help');
      else if (name === 'v') flags.add('version');
      else flags.add(name);
    }
  }

  return { positional, values, flags };
}

export function parseClientList(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
}
