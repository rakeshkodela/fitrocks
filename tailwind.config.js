// Rebuild styles.css after changing classes (run from the overload folder):
//   npx tailwindcss@3 -c dev/tailwind.config.js -i dev/styles.src.css -o styles.css --minify
const path = require('path');
const root = path.join(__dirname, '..');
const v = n => `rgb(var(--c-${n}) / <alpha-value>)`;
module.exports = {
  content: [path.join(root, 'index.html'), path.join(root, 'app.js')],
  theme: { extend: {
    colors: { floor: v('floor'), panel: v('panel'), raised: v('raised'), line: v('line'), ink: v('ink'), soft: v('soft'), act: v('act'), onact: v('onact'), good: v('good'), ongood: v('ongood'), bad: v('bad') },
    fontFamily: { sans: ['Archivo', 'system-ui', 'sans-serif'] }
  } }
};
