declare const __VERSION__: string | undefined;

export function getVersion(): string {
  return typeof __VERSION__ !== 'undefined' && __VERSION__ ? __VERSION__ : '0.0.0-dev';
}
