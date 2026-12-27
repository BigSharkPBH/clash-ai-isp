import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const START_MARKER = '// === RESIDENTIAL_PROXIES_START ===';
const END_MARKER = '// === RESIDENTIAL_PROXIES_END ===';

const proxiesPath = process.argv[2]
    ? path.resolve(process.argv[2])
    : path.resolve(rootDir, '../clash-ai-isp-private/proxies.json');
const outputPath = process.argv[3]
    ? path.resolve(process.argv[3])
    : path.resolve(rootDir, 'dist/override.private.js');

const templatePath = path.resolve(rootDir, 'override.js');

if (!fs.existsSync(proxiesPath)) {
    console.error(`找不到私有代理配置文件：${proxiesPath}`);
    console.error('用法: node scripts/build-private.mjs [proxies.json路径] [输出文件路径]');
    process.exit(1);
}

const template = fs.readFileSync(templatePath, 'utf8');
const proxies = JSON.parse(fs.readFileSync(proxiesPath, 'utf8'));

if (!Array.isArray(proxies) || proxies.length === 0) {
    console.error('错误：proxies.json 必须是非空的 JSON 数组。');
    process.exit(1);
}

const startIdx = template.indexOf(START_MARKER);
const endIdx = template.indexOf(END_MARKER);
if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    console.error('错误：override.js 中缺少 RESIDENTIAL_PROXIES 标记。');
    process.exit(1);
}

const injectedBlock =
    START_MARKER +
    '\nconst RESIDENTIAL_PROXIES = ' +
    JSON.stringify(proxies, null, 4) +
    ';\n' +
    END_MARKER;

const output =
    template.slice(0, startIdx) +
    injectedBlock +
    template.slice(endIdx + END_MARKER.length);

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, output, 'utf8');
console.log(`已生成私有覆写脚本：${outputPath}`);
