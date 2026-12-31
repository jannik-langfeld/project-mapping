import './style.css';
import './net/phone.css';
import './desk.css';
import { startEditor } from './editor';
import { startPhone } from './net/phone';
import { startOutput } from './output';
import { startScanner } from './scan/phone';

try {
  const code = /^#spiel=([a-z0-9]{4,20})$/.exec(location.hash)?.[1];
  const scan = /^#scan=([a-z0-9]{4,20})$/.exec(location.hash)?.[1];
  if (code) startPhone(code);
  else if (scan) startScanner(scan);
  else if (location.hash === '#beamer') startOutput();
  else startEditor();
} catch (error) {
  document.body.textContent = error instanceof Error ? error.message : String(error);
}
