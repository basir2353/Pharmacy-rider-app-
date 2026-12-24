/**
 * AGP 9+ rejects proguard-android.txt in library build.gradle — patch after npm install.
 */
const fs = require('fs');
const path = require('path');

const file = path.join(
  __dirname,
  '..',
  'node_modules',
  'react-native-blob-util',
  'android',
  'build.gradle',
);

if (!fs.existsSync(file)) {
  console.warn('[apply-blob-util-fix] react-native-blob-util not installed; skip');
  process.exit(0);
}

const from = "getDefaultProguardFile('proguard-android.txt')";
const to = "getDefaultProguardFile('proguard-android-optimize.txt')";
let text = fs.readFileSync(file, 'utf8');
if (text.includes(from)) {
  text = text.replace(from, to);
  fs.writeFileSync(file, text);
  console.log('[apply-blob-util-fix] applied proguard-android-optimize.txt');
} else if (text.includes(to)) {
  console.log('[apply-blob-util-fix] already applied');
} else {
  console.warn('[apply-blob-util-fix] pattern not found; check library version');
}