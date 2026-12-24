// Copies the finished web build into the Android app. Run through: npm run android
import fs from 'node:fs'; import path from 'node:path'; const root = path.resolve(import.meta.dirname, '..'), from = path.join(root, 'dist'), to = path.join(root, 'android/app/src/main/assets/www');
if (!fs.existsSync(path.join(from, 'index.html'))) { console.error('No web build yet. Run: npm run build'); process.exit(1); }
fs.rmSync(to, { recursive: true, force: true }); fs.cpSync(from, to, { recursive: true, filter: f => !/(\/sw\.js|\.map|icon-mask-512\.png)$/.test(f) });
const v = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version, g = path.join(root, 'android/app/build.gradle'), [a, b, c] = v.split('.').map(Number); fs.writeFileSync(g, fs.readFileSync(g, 'utf8').replace(/versionCode \d+/, `versionCode ${a * 10000 + b * 100 + c}`).replace(/versionName "[^"]*"/, `versionName "${v}"`));
console.log(`Game ${v} is inside the Android app. Open the android folder in Android Studio, or run ./gradlew assembleDebug there.`);
