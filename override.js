// ================================================================
// Clash / Mihomo / FlClash 链式静态住宅代理覆写脚本（独立无远端依赖版）
// 仓库地址：https://github.com/BigSharkPBH/clash-ai-isp
// 核心策略：
//   1. 主力固定 + 仅断线时自动 fallback 到延迟最低的美国节点
//   2. Google Play 按进程 + 全套域名统一分组（修复 services.googleapis.cn 误走直连）
//   3. Google 账号 / Gemini / AI 锁静态 IP（不再误拆 googleusercontent）
//   4. 常见海外下载源、网盘、开发源与社交应用全走高速代理，国内直连
// ================================================================

// 1. 策略组名称
const GROUP_STATIC = '🏠 静态住宅IP';
const GROUP_DIALER = '✈️ 前置中转';
const GROUP_DAILY = '🌐 日常高速代理';
const GROUP_PLAY = '📱 Google Play';
const GROUP_FALLBACK = '🛡️ 智能容灾通道';
const GROUP_PRIMARY = '🎯 固定主力节点';
const GROUP_BACKUP_US = '⚡ 备用最低延迟 (美国)';
const GROUP_FINAL = '🐟 漏网之鱼';

// 2. 静态住宅代理配置（普通用户直接修改此处；Worker / 构建脚本会自动替换下方标记区间）
// === RESIDENTIAL_PROXIES_START ===
const RESIDENTIAL_PROXIES = [
    {
        name: '🏠 静态住宅节点',
        server: 'your.isp-proxy.example',
        port: 1080,
        type: 'socks5',
        username: 'YOUR_USERNAME',
        password: 'YOUR_PASSWORD',
        tls: false,
        udp: true
    }
];
// === RESIDENTIAL_PROXIES_END ===

// 3. 顶部快捷自定义区（个人临时增删域名可直接往这 3 个数组里加）
const CUSTOM_STATIC_IP_DOMAINS = [];
const CUSTOM_HIGH_SPEED_DOMAINS = [];
const CUSTOM_DIRECT_DOMAINS = [];

// 美国节点匹配正则（用于自动筛选美国备用池）
const US_NODE_REGEX = /美国|US|🇺🇸|United States|America|洛杉矶|西雅图|硅谷|达拉斯|芝加哥|纽约|圣何塞|凤凰城|波特兰|亚特兰大|迈阿密|华盛顿|拉斯维加斯/i;

// 4. 分流规则清单（欢迎提交 PR 补充完善）
// 异地组网直连放行（放在防泄漏规则之前，避免拦截 EasyTier / Tailscale 的 STUN P2P 打洞与虚拟网段）
const vpnDirectRules = [
    'PROCESS-NAME,easytier-core.exe,DIRECT',
    'PROCESS-NAME,easytier-gui.exe,DIRECT',
    'PROCESS-NAME,easytier-core,DIRECT',
    'PROCESS-NAME,tailscaled.exe,DIRECT',
    'PROCESS-NAME,tailscaled,DIRECT',
    'IP-CIDR,100.64.0.0/10,DIRECT,no-resolve',
    'DOMAIN-SUFFIX,ts.net,DIRECT',
    'DOMAIN-SUFFIX,tailscale.com,DIRECT',
    'DOMAIN-SUFFIX,easytier.cn,DIRECT',
    'DOMAIN-SUFFIX,easytier.top,DIRECT'
];

const blockAndLeakRules = [
    'DOMAIN-KEYWORD,adservice,REJECT',
    'DOMAIN-SUFFIX,googleadservices.com,REJECT',
    'DOMAIN-SUFFIX,doubleclick.net,REJECT',
    'AND,((NETWORK,UDP),(DST-PORT,443)),REJECT',
    'DOMAIN-KEYWORD,stun,REJECT',
    'DOMAIN-KEYWORD,turn,REJECT',
    'AND,((NETWORK,UDP),(DST-PORT,3478-3479)),REJECT',
    'AND,((NETWORK,UDP),(DST-PORT,5349-5350)),REJECT',
    'AND,((NETWORK,UDP),(DST-PORT,19302-19309)),REJECT'
];

// Google Play 进程级 + 域名级整套打包（彻底杜绝 services.googleapis.cn 走直连或子域劈叉）
const googlePlayProcessRules = [
    'PROCESS-NAME,com.android.vending,' + GROUP_PLAY
];

const googlePlayDomains = [
    'services.googleapis.cn',
    'googleapis.cn',
    'play.google.com',
    'play.googleapis.com',
    'play-fe.googleapis.com',
    'play-apps-features.googleapis.com',
    'play-lh.googleusercontent.com',
    'playatoms-pa.googleapis.com',
    'android.clients.google.com',
    'android.googleapis.com',
    'xn--ngstr-lra8j.com',
    'gvt1.com',
    'gvt2.com',
    'gvt3.com'
];

// 高速大流量应用：公开安装包、YouTube、云盘下载、开发源、流媒体与社交（不占静态住宅带宽）
const highSpeedDomains = [
    // Google 公开下载与网盘大文件（保留普通 googleusercontent 给 Gemini/Google 静态 IP 同路）
    'dl.google.com', 'dl-ssl.google.com', 'drive.usercontent.google.com',

    // YouTube 视频与媒体流
    'googlevideo.com', 'youtube.com', 'youtu.be', 'ytimg.com', 'ggpht.com', 'youtubei.googleapis.com',

    // 社交与通讯
    'twitter.com', 'x.com', 'twimg.com', 't.co',
    'telegram.org', 't.me', 'telegra.ph', 'tdesktop.com',
    'discord.com', 'discordapp.com', 'discordapp.net', 'discord.gg', 'discord.media',
    'reddit.com', 'redd.it', 'redditstatic.com', 'redditmedia.com',
    'linkedin.com', 'licdn.com',

    // 开发者、模型权重、容器与软件包下载源
    'huggingface.co', 'hf.co',
    'github.com', 'githubusercontent.com', 'githubassets.com', 'github.io',
    'cdnjs.cloudflare.com',
    'docker.com', 'docker.io', 'ghcr.io', 'quay.io', 'gcr.io',
    'npmjs.org', 'npmjs.com', 'pypi.org', 'pythonhosted.org', 'brew.sh', 'crates.io', 'anaconda.org', 'conda.io',

    // 常见海外网盘与大文件分发
    'dropbox.com', 'dropboxusercontent.com', 'dropboxstatic.com',
    'mega.nz', 'mega.co.nz', 'mega.io',
    'mediafire.com', 'box.com', 'boxcdn.net',
    '1drv.ms', 'onedrive.live.com',

    // 流媒体与游戏商店浏览（Steam 下载本身走下方直连）
    'netflix.com', 'nflxvideo.net', 'nflximg.net',
    'spotify.com', 'scdn.co', 'twitch.tv', 'ttvnw.net',
    'steampowered.com', 'steamcommunity.com'
];

// Telegram 官方 IPv4 网段与公共 DNS 探测 IP
const highSpeedExtraRules = [
    'IP-CIDR,91.108.4.0/22,' + GROUP_DAILY + ',no-resolve',
    'IP-CIDR,91.108.8.0/22,' + GROUP_DAILY + ',no-resolve',
    'IP-CIDR,91.108.12.0/22,' + GROUP_DAILY + ',no-resolve',
    'IP-CIDR,91.108.16.0/22,' + GROUP_DAILY + ',no-resolve',
    'IP-CIDR,91.108.20.0/22,' + GROUP_DAILY + ',no-resolve',
    'IP-CIDR,91.108.56.0/22,' + GROUP_DAILY + ',no-resolve',
    'IP-CIDR,91.105.192.0/23,' + GROUP_DAILY + ',no-resolve',
    'IP-CIDR,149.154.160.0/20,' + GROUP_DAILY + ',no-resolve',
    'IP-CIDR,185.76.151.0/24,' + GROUP_DAILY + ',no-resolve',
    'IP-CIDR,8.8.4.4/32,' + GROUP_DAILY + ',no-resolve',
    'IP-CIDR,8.8.8.8/32,' + GROUP_DAILY + ',no-resolve',
    'IP-CIDR,1.1.1.1/32,' + GROUP_DAILY + ',no-resolve'
];

// 挑 IP 的核心服务（AI、Google 账号/搜索/Gemini、风控与支付验证 -> 走静态住宅 IP）
const staticIpKeywords = ['openai', 'claude', 'anthropic', 'google-analytics'];
const staticIpDomains = [
    'chatgpt.com', 'openai.com', 'chat.com', 'sora.com', 'oaiuc.com', 'oaistatic.com',
    'oaiusercontent.com', 'openaiapi-site.azureedge.net', 'chatgpt.livekit.cloud', 'crixet.com',
    'claude.ai', 'platform.claude.com', 'anthropic.com', 'claudeusercontent.com',
    'anthropicusercontent.com', 'anthropiccdn.com', 'clau.de',
    'gemini.google.com', 'aistudio.google.com', 'generativelanguage.googleapis.com',
    'ai.google.dev', 'notebooklm.google', 'notebooklm.google.com', 'proactive.google.com', 'labs.google',
    'accounts.google.com', 'myaccount.google.com', 'payments.google.com', 'pay.google.com',
    'google-analytics.com', 'google.com', 'googleapis.com', 'googleusercontent.com', 'gstatic.com', 'google', 'goog',
    'copilot.microsoft.com', 'bing.com', 'edgeservices.bing.com', 'sydney.bing.com', 'api.msn.com', 'assets.msn.com',
    'perplexity.ai', 'pplx.ai', 'cursor.sh', 'cursor.com', 'cursor-cdn.com', 'x.ai', 'grok.com',
    'poe.com', 'quora.com', 'quora-static.net', 'midjourney.com', 'cdn.midjourney.com',
    'elevenlabs.io', 'runwayml.com', 'muse.ai', 'museai.com',
    'client-api.arkoselabs.com', 'openai-api.arkoselabs.com', 'auth0.com',
    'stripe.com', 'stripe.network', 'stripecdn.com', 'hcaptcha.com', 'cloudflare.com', 'challenges.cloudflare.com',
    'ssrdog.com',
    'withpersona.com', 'identrust.com', 'siftscience.com',
    'intercom.com', 'intercom.io', 'intercomcdn.com', 'intercomassets.com', 'sentry.io', 'datadoghq.com'
];

// 系统与国内直连（内置 GeoData，零远端依赖）
const directRules = [
    'GEOSITE,private,DIRECT',
    'GEOIP,LAN,DIRECT,no-resolve',
    'DOMAIN-SUFFIX,microsoft.com,DIRECT',
    'DOMAIN-SUFFIX,windowsupdate.com,DIRECT',
    'DOMAIN-SUFFIX,office.com,DIRECT',
    'DOMAIN-SUFFIX,apple.com,DIRECT',
    'DOMAIN-SUFFIX,icloud.com,DIRECT',
    'DOMAIN-SUFFIX,itunes.com,DIRECT',
    'DOMAIN-SUFFIX,cdn-apple.com,DIRECT',
    'DOMAIN-SUFFIX,steamcontent.com,DIRECT',
    'PROCESS-NAME,steam.exe,DIRECT',
    'GEOSITE,cn,DIRECT',
    'GEOIP,CN,DIRECT'
];

// 5. 全局与 DNS 防泄漏配置
const globalConfig = {
    'bind-address': '*',
    'tcp-concurrent': true,
    'geodata-mode': true,
    'geo-auto-update': true,
    'geo-update-interval': 24,
    profile: { 'store-selected': true, 'store-fake-ip': true }
};

const domesticNameservers = ['223.5.5.5', '119.29.29.29', 'https://223.5.5.5/dns-query', 'https://doh.pub/dns-query'];
const foreignNameservers = ['https://cloudflare-dns.com/dns-query', 'https://8.8.4.4/dns-query#ecs=1.1.1.1/24&ecs-override=true'];
const foreignNameserversWithDialer = foreignNameservers.map(function (s) {
    return s + (s.indexOf('#') !== -1 ? '&' : '#') + GROUP_DIALER;
});

const dnsConfig = {
    enable: true,
    listen: '0.0.0.0:1053',
    ipv6: false,
    'prefer-h3': false,
    'respect-rules': false,
    'use-system-hosts': false,
    'cache-algorithm': 'arc',
    'enhanced-mode': 'fake-ip',
    'fake-ip-range': '198.18.0.1/16',
    'fake-ip-filter': [
        '+.lan', '+.local', '*.localdomain', '*.localhost', '*.invalid', '+.ts.net',
        '+.pool.ntp.org', 'time.*.com', 'ntp.*.com', '+.edu.cn', '*.ntp.org.cn', 'time1.cloud.tencent.com',
        '+.msftconnecttest.com', '+.msftncsi.com',
        'localhost.ptlogin2.qq.com', 'localhost.sec.qq.com', 'localhost.work.weixin.qq.com',
        '+.srv.nintendo.net', 'xbox.*.microsoft.com', 'xnotify.xboxlive.com', 'lens.l.google.com',
        'music.163.com', '*.music.163.com', '*.126.net', 'musicapi.taihe.com', 'music.taihe.com',
        'songsearch.kugou.com', 'trackercdn.kugou.com', '*.kuwo.cn', 'y.qq.com', '*.y.qq.com',
        '*.music.migu.cn', 'music.migu.cn', 'mesu.apple.com', 'swscan.apple.com', 'swdownload.apple.com'
    ],
    'default-nameserver': ['223.5.5.5', '1.2.4.8'],
    nameserver: foreignNameserversWithDialer,
    'proxy-server-nameserver': domesticNameservers.slice(),
    'nameserver-policy': {
        '+.googleapis.cn': foreignNameserversWithDialer,
        'geosite:cn': domesticNameservers
    }
};

// 6. 主入口函数
function main(config) {
    const toSuffixRules = function (domains, target) {
        return domains
            .map(function (d) { return String(d || '').trim(); })
            .filter(Boolean)
            .map(function (d) { return 'DOMAIN-SUFFIX,' + d + ',' + target; });
    };

    const airportProxies = Array.isArray(config.proxies) ? config.proxies : [];
    if (airportProxies.length === 0) {
        throw new Error('错误：订阅文件中未找到任何可用代理节点。');
    }

    const airportProxyNames = airportProxies.map(function (p) { return p.name; });
    const usNodes = airportProxyNames.filter(function (n) { return US_NODE_REGEX.test(n); });
    const otherNodes = airportProxyNames.filter(function (n) { return !US_NODE_REGEX.test(n); });
    const orderedAirportNodes = usNodes.concat(otherNodes);

    const residentialProxies = RESIDENTIAL_PROXIES.map(function (p) {
        return Object.assign({ 'dialer-proxy': GROUP_DIALER }, p);
    });
    const residentialProxyNames = residentialProxies.map(function (p) { return p.name; });
    config.proxies = airportProxies.concat(residentialProxies);

    const groupBaseOption = {
        interval: 0,
        timeout: 3000,
        url: 'http://www.gstatic.com/generate_204',
        lazy: true,
        'max-failed-times': 3,
        hidden: false
    };

    config['proxy-groups'] = [
        Object.assign({}, groupBaseOption, { name: GROUP_STATIC, type: 'select', proxies: residentialProxyNames }),
        Object.assign({}, groupBaseOption, { name: GROUP_PRIMARY, type: 'select', proxies: orderedAirportNodes }),
        Object.assign({}, groupBaseOption, { name: GROUP_DAILY, type: 'select', proxies: [GROUP_FALLBACK, GROUP_PRIMARY, GROUP_BACKUP_US, 'DIRECT'].concat(orderedAirportNodes) }),
        Object.assign({}, groupBaseOption, { name: GROUP_PLAY, type: 'select', proxies: [GROUP_DAILY, GROUP_STATIC, GROUP_PRIMARY, GROUP_BACKUP_US, 'DIRECT'] }),
        Object.assign({}, groupBaseOption, { name: GROUP_DIALER, type: 'select', proxies: [GROUP_FALLBACK, GROUP_PRIMARY, GROUP_BACKUP_US].concat(orderedAirportNodes) }),
        Object.assign({}, groupBaseOption, { name: GROUP_FALLBACK, type: 'fallback', url: 'http://www.gstatic.com/generate_204', interval: 180, proxies: [GROUP_PRIMARY, GROUP_BACKUP_US] }),
        Object.assign({}, groupBaseOption, { name: GROUP_BACKUP_US, type: 'url-test', url: 'http://www.gstatic.com/generate_204', interval: 300, tolerance: 50, proxies: usNodes.length > 0 ? usNodes : airportProxyNames }),
        Object.assign({}, groupBaseOption, { name: GROUP_FINAL, type: 'select', proxies: [GROUP_DAILY, 'DIRECT', GROUP_STATIC] })
    ];

    Object.assign(config, globalConfig);

    const baseDns = (config.dns && typeof config.dns === 'object') ? config.dns : {};
    const basePolicy = (baseDns['nameserver-policy'] && typeof baseDns['nameserver-policy'] === 'object') ? baseDns['nameserver-policy'] : {};
    const dnsPolicy = Object.assign({}, basePolicy, dnsConfig['nameserver-policy']);

    const coveredByBase = function (host) {
        return Object.keys(basePolicy).some(function (k) {
            if (k.indexOf(':') !== -1) return false;
            const d = k.replace(/^[+*]\./, '').toLowerCase();
            return host === d || host.endsWith('.' + d);
        });
    };

    for (let i = 0; i < config.proxies.length; i++) {
        const host = String(config.proxies[i].server || '').toLowerCase();
        if (!host || /^[\d.]+$/.test(host) || host.indexOf(':') !== -1) continue;
        if (coveredByBase(host) || dnsPolicy[host]) continue;
        dnsPolicy[host] = domesticNameservers;
    }

    const baseProviders = (config['rule-providers'] && typeof config['rule-providers'] === 'object') ? config['rule-providers'] : {};
    const dnsRuleSets = {};
    const policyKeys = Object.keys(dnsPolicy);
    for (let i = 0; i < policyKeys.length; i++) {
        const k = policyKeys[i];
        if (k.indexOf('rule-set:') !== 0) continue;
        const names = k.slice('rule-set:'.length).split(',').map(function (n) { return n.trim(); });
        if (names.every(function (n) { return Boolean(baseProviders[n]); })) {
            names.forEach(function (n) { dnsRuleSets[n] = baseProviders[n]; });
        } else {
            delete dnsPolicy[k];
        }
    }

    config.dns = Object.assign({}, dnsConfig, { 'nameserver-policy': dnsPolicy });

    const baseDefaultNs = Array.isArray(baseDns['default-nameserver']) ? baseDns['default-nameserver'] : [];
    config.dns['default-nameserver'] = baseDefaultNs.concat(dnsConfig['default-nameserver'])
        .filter(function (v, idx, arr) { return arr.indexOf(v) === idx; });

    const isLoopbackNs = function (s) {
        return /^(?:[a-z]+:\/\/)?(?:127\.|localhost\b|\[?::1\]?|0\.0\.0\.0)/i.test(String(s));
    };
    const basePsn = Array.isArray(baseDns['proxy-server-nameserver']) ? baseDns['proxy-server-nameserver'] : [];
    const baseNs = Array.isArray(baseDns.nameserver) ? baseDns.nameserver.filter(function (s) { return !isLoopbackNs(s); }) : [];
    const psn = basePsn.some(isLoopbackNs)
        ? basePsn.filter(function (s) { return !isLoopbackNs(s); }).concat(baseNs)
        : basePsn;
    if (psn.length > 0) {
        config.dns['proxy-server-nameserver'] = psn.filter(function (v, idx, arr) { return arr.indexOf(v) === idx; });
    } else {
        delete config.dns['proxy-server-nameserver'];
    }

    config['rule-providers'] = Object.assign({}, dnsRuleSets);

    const staticKeywordRules = staticIpKeywords.map(function (k) {
        return 'DOMAIN-KEYWORD,' + k + ',' + GROUP_STATIC;
    });

    config.rules = []
        .concat(vpnDirectRules)
        .concat(blockAndLeakRules)
        .concat(toSuffixRules(CUSTOM_DIRECT_DOMAINS, 'DIRECT'))
        .concat(toSuffixRules(CUSTOM_HIGH_SPEED_DOMAINS, GROUP_DAILY))
        .concat(toSuffixRules(CUSTOM_STATIC_IP_DOMAINS, GROUP_STATIC))
        .concat(googlePlayProcessRules)
        .concat(toSuffixRules(googlePlayDomains, GROUP_PLAY))
        .concat(toSuffixRules(highSpeedDomains, GROUP_DAILY))
        .concat(highSpeedExtraRules)
        .concat(staticKeywordRules)
        .concat(toSuffixRules(staticIpDomains, GROUP_STATIC))
        .concat(directRules)
        .concat(['MATCH,' + GROUP_FINAL]);

    return config;
}
