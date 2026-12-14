import { existsSync } from 'node:fs';

if (process.env.HUSKY !== '0' && existsSync('.git')) {
  const { install } = await import('husky');
  install();
}
