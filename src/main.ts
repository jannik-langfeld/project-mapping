import './style.css';
import { startEditor } from './editor';
import { startOutput } from './output';

try {
  if (location.hash === '#beamer') startOutput();
  else startEditor();
} catch (error) {
  document.body.textContent = error instanceof Error ? error.message : String(error);
}
