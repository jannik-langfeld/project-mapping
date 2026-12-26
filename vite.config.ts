import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Alles landet in einer einzigen HTML-Datei: Sie läuft als Webseite und per Doppelklick.
export default defineConfig({ base: './', plugins: [viteSingleFile()] });
