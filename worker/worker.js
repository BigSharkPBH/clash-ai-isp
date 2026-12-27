/**
 * Cloudflare Worker: 动态拼装公开规则脚本与私有静态住宅代理凭据
 *
 * 访问路径：https://<你的域名>/<ACCESS_TOKEN>/override.js
 * 可选参数：?nocache=1 跳过短暂缓存强制拉取最新文件
 *
 * 需要在 Cloudflare Worker 的 Settings -> Variables and Secrets 中配置：
 * - ACCESS_TOKEN   (Secret) : 自定义随机访问口令（建议 32 位以上随机字符串）
 * - GITHUB_TOKEN   (Secret) : GitHub Fine-grained PAT（仅授予私有仓 Contents: Read-only 权限）
 * - PUBLIC_REPO    (Text)   : 公开仓，格式 "owner/clash-ai-isp"
 * - PRIVATE_REPO   (Text)   : 私有仓，格式 "owner/clash-ai-isp-private"
 * - PUBLIC_BRANCH  (Text, 可选, 默认 "main")
 * - PRIVATE_BRANCH (Text, 可选, 默认 "main")
 * - PUBLIC_FILE    (Text, 可选, 默认 "override.js")
 * - PRIVATE_FILE   (Text, 可选, 默认 "proxies.json")
 */

const START_MARKER = '// === RESIDENTIAL_PROXIES_START ===';
const END_MARKER = '// === RESIDENTIAL_PROXIES_END ===';

function timingSafeEqual(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string') return false;
    const encoder = new TextEncoder();
    const aBytes = encoder.encode(a);
    const bBytes = encoder.encode(b);
    if (aBytes.length !== bBytes.length) return false;
    let diff = 0;
    for (let i = 0; i < aBytes.length; i++) {
        diff |= aBytes[i] ^ bBytes[i];
    }
    return diff === 0;
}

function injectProxies(template, proxies) {
    const startIdx = template.indexOf(START_MARKER);
    const endIdx = template.indexOf(END_MARKER);
    if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
        throw new Error('Template missing RESIDENTIAL_PROXIES markers');
    }

    const injectedBlock =
        START_MARKER +
        '\nconst RESIDENTIAL_PROXIES = ' +
        JSON.stringify(proxies, null, 4) +
        ';\n' +
        END_MARKER;

    return (
        template.slice(0, startIdx) +
        injectedBlock +
        template.slice(endIdx + END_MARKER.length)
    );
}

async function fetchGitHubFile(repo, branch, filePath, token, bypassCache) {
    const url = `https://raw.githubusercontent.com/${repo}/${branch}/${filePath}`;
    const headers = {
        'User-Agent': 'clash-ai-isp-worker'
    };
    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    const resp = await fetch(url, {
        headers,
        cf: bypassCache ? { cacheTtl: 0, cacheEverything: false } : { cacheTtl: 60 }
    });

    if (!resp.ok) {
        throw new Error(`Failed to fetch ${repo}/${filePath}: HTTP ${resp.status}`);
    }
    return resp.text();
}

export default {
    async fetch(request, env) {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
            return new Response('Method Not Allowed', { status: 405 });
        }

        const url = new URL(request.url);
        const parts = url.pathname.replace(/^\/+|\/+$/g, '').split('/');

        // 仅允许 /<ACCESS_TOKEN>/override.js
        if (parts.length !== 2 || parts[1] !== 'override.js') {
            return new Response('Not Found', { status: 404 });
        }

        if (!env.ACCESS_TOKEN || !timingSafeEqual(parts[0], env.ACCESS_TOKEN)) {
            return new Response('Not Found', { status: 404 });
        }

        if (!env.PUBLIC_REPO || !env.PRIVATE_REPO || !env.GITHUB_TOKEN) {
            return new Response('Worker environment variables not configured', { status: 500 });
        }

        const publicBranch = env.PUBLIC_BRANCH || 'main';
        const privateBranch = env.PRIVATE_BRANCH || 'main';
        const publicFile = env.PUBLIC_FILE || 'override.js';
        const privateFile = env.PRIVATE_FILE || 'proxies.json';
        const bypassCache = url.searchParams.get('nocache') === '1';

        try {
            const [templateText, proxiesText] = await Promise.all([
                fetchGitHubFile(env.PUBLIC_REPO, publicBranch, publicFile, null, bypassCache),
                fetchGitHubFile(env.PRIVATE_REPO, privateBranch, privateFile, env.GITHUB_TOKEN, bypassCache)
            ]);

            const proxies = JSON.parse(proxiesText);
            if (!Array.isArray(proxies) || proxies.length === 0) {
                throw new Error('proxies.json must be a non-empty JSON array');
            }

            const output = injectProxies(templateText, proxies);

            return new Response(request.method === 'HEAD' ? null : output, {
                status: 200,
                headers: {
                    'Content-Type': 'application/javascript; charset=utf-8',
                    'Cache-Control': 'no-store, private'
                }
            });
        } catch (err) {
            return new Response(`Error assembling override script: ${err.message}`, {
                status: 502,
                headers: { 'Content-Type': 'text/plain; charset=utf-8' }
            });
        }
    }
};
