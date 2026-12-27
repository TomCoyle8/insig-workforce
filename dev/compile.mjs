// Compiles site/index.html into build/app.js and build/app.css. Usage (from insig/): node repo/dev/compile.mjs
// Needs @babel/standalone@7.23.5 and tailwindcss@3.4.17 installed in the folder named by NODE_DEPS (default ./sectest).
import fs from 'fs'; import path from 'path'; import { createRequire } from 'module'; import { execFileSync } from 'child_process';
const deps = path.resolve(process.env.NODE_DEPS || 'sectest'); const need = createRequire(deps + '/x.js');
const s = fs.readFileSync('site/index.html', 'utf8');
const jsx = s.split('<script type="text/babel" data-presets="react">')[1].split('</script>')[0];
fs.writeFileSync('build/app.js', need('@babel/standalone').transform(jsx, { presets: ['react'], comments: false, compact: true, minified: true }).code);
const conf = s.match(/tailwind\.config = ([\s\S]*?)\n<\/script>/)[1].replace(/;\s*$/, '');
fs.writeFileSync(deps + '/tw.cjs', `module.exports = Object.assign(${conf}, { content: [${JSON.stringify(path.resolve('site/index.html').replace(/\\/g, '/'))}] });`);
fs.writeFileSync(deps + '/tw.css', '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n' + s.match(/<style type="text\/tailwindcss">([\s\S]*?)<\/style>/)[1]);
execFileSync(process.execPath, [path.join(path.dirname(need.resolve('tailwindcss/package.json')), 'lib/cli.js'), '-c', deps + '/tw.cjs', '-i', deps + '/tw.css', '-o', 'build/app.css', '--minify'], { stdio: 'inherit' });
console.log('app.js', fs.statSync('build/app.js').size, 'app.css', fs.statSync('build/app.css').size);
