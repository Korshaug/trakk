// Testavhengigheter: playwright-core og @garmin/fitsdk. Sett TRAKK_DEPS til en node_modules-mappe,
// eller kjør «npm install» i tester/ (node_modules ligger da her).
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const base = process.env.TRAKK_DEPS
  ? pathToFileURL(process.env.TRAKK_DEPS.split('\\').join('/') + '/').href
  : new URL('./node_modules/', import.meta.url).href;
export const req = createRequire(base);
