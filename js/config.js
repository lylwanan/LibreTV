// 全局常量配置
const PROXY_URL = '/proxy/';    // 适用于 Cloudflare, Netlify (带重写), Vercel (带重写)
// 是否让视频的二进制分片(ts/key/initSegment)走服务端 /proxy/ 中转。
// 背景: 视频源站常按客户端 IP/地域限速，本地直连分片可能只有 ~100KB/s 而频繁卡顿;
// 而部署服务器(VPS)到源站往往快数倍。开启后 m3u8 播放列表仍直连(体积只有几 KB),
// 分片优先走代理，自动模式仅在失败或超时时尝试直连，直连成功后保留 30 秒。
// 若你的服务器到源站并不比本地快，或担心服务器带宽/流量成本，可将其设为 false。
const VIDEO_PROXY_ENABLED = true;
// const HOPLAYER_URL = 'https://hoplayer.com/index.html';
const SEARCH_HISTORY_KEY = 'videoSearchHistory';
const MAX_HISTORY_ITEMS = 5;

// 密码保护配置
const PASSWORD_CONFIG = {
    localStorageKey: 'passwordVerified',  // 存储验证状态的键名
    verificationTTL: 90 * 24 * 60 * 60 * 1000,  // 验证有效期（90天，约3个月）
};

// 网站信息配置
const SITE_CONFIG = {
    name: 'LibreTV',
    url: 'https://libretv.is-an.org',
    description: '免费在线视频搜索与观看平台',
    logo: 'image/logo.png',
    version: '1.0.3'
};

// 失效的API站点配置
const DISABLED_API_SITES = {
    ruyi: {
        api: 'https://cj.rycjapi.com/api.php/provide/vod',
        name: '如意资源',
    },
    tyyszy: {
        api: 'https://tyyszy.com/api.php/provide/vod',
        name: '天涯资源',
    },
    xiaomaomi: {
        api: 'https://zy.xiaomaomi.cc/api.php/provide/vod',
        name: '小猫咪资源',
    },
    heimuer: {
        api: 'https://json.heimuer.xyz/api.php/provide/vod',
        name: '黑木耳',
        detail: 'https://heimuer.tv', 
    },
    wolong: {
        api: 'https://wolongzyw.com/api.php/provide/vod',
        name: '卧龙资源',
    }, 
    hwba: {
        api: 'https://cjhwba.com/api.php/provide/vod',
        name: '华为吧资源',
    },
    dbzy: {
        api: 'https://dbzy.com/api.php/provide/vod',
        name: '豆瓣资源',
    },
    mozhua: {
        api: 'https://mozhuazy.com/api.php/provide/vod',
        name: '魔爪资源',
    },
    yinghua: {
        api: 'https://m3u8.apiyhzy.com/api.php/provide/vod',
        name: '樱花资源'
    },
    wwzy: {
        api: 'https://wwzy.tv/api.php/provide/vod',
        name: '旺旺短剧'
    },
    ikun: {
        api: 'https://ikunzyapi.com/api.php/provide/vod',
        name: 'iKun资源'
    },
    haiwaikan: {
        api: 'https://haiwaikan.com/api.php/provide/vod',
        name: '海外看 采集',
    },
    suoniapi: {
        api: 'https://suoniapi.com/api.php/provide/vod',
        name: '索尼 采集',
    },
    kuaifan: {
        api: 'https://api.kuaifan.tv/api.php/provide/vod',
        name: '快帆 采集',
    },
    leshiapi: {
        api: 'https://leshiapi.com/api.php/provide/vod',
        name: '乐视',
    },
    tyyszy: {
        api: 'http://tyyszy.com/api.php/provide/vod',
        name: '影视 • 天涯',
    },
    ffzy: {
        api: 'http://ffzy.tv/api.php/provide/vod',
        name: '影视 • 非凡[直连]',
    },
    wolongzyw: {
        api: 'https://wolongzyw.com/api.php/provide/vod',
        name: '影视 • 卧龙资源[直连]',
    },
    ukuapi: {
        api: 'https://api.ukuapi.com/api.php/provide/vod',
        name: '影视 • 尤酷[直连]',
    },
    vs: {
        api: 'https://vs.okcdn100.top/api.php/provide/vod',
        name: '影视 • 小绵阳',
    },


    // 以下是重复的
    bfzyapi: {
        api: 'https://bfzyapi.com/api.php/provide/vod',
        name: '暴風 采集',
    },
    jszyapi: {
        api: 'https://jszyapi.com/api.php/provide/vod',
        name: '影视 • 极速[直连]',
    },
    apibdzy: {
        api: 'https://api.apibdzy.com/api.php/provide/vod',
        name: '百度 采集',
    },
    caiji: {
        api: 'http://caiji.dyttzyapi.com/api.php/provide/vod',
        name: '影视 • 电影天堂',
    },
}

// API站点配置
const API_SITES = {
    dyttzy: {
        api: 'https://api.dyttcj.com/api.php/provide/vod',
        name: '电影天堂资源',
    },
    bfzy: {
        api: 'https://bfzy2.tv/api.php/provide/vod',
        name: '暴风资源',
    },
    ffzy: {
        api: 'http://ffzy5.tv/api.php/provide/vod',
        name: '非凡影视',
        detail: 'http://ffzy5.tv', 
    },
    zy360: {
        api: 'https://360zy.com/api.php/provide/vod',
        name: '360资源',
    },
    iqiyi: {
        api: 'https://www.iqiyizyapi.com/api.php/provide/vod',
        name: 'iqiyi资源',
    },
    jisu: {
        api: 'https://jszyapicj.com/api.php/provide/vod',
        name: '极速资源',
    },
    mdzy: {
        api: 'https://www.mdzyapi.com/api.php/provide/vod',
        name: '魔都资源',
    },
    zuid: {
        api: 'https://api.zuidapi.com/api.php/provide/vod',
        name: '最大资源'
    },
    baidu: {
        api: 'https://api.apibdzy.com/api.php/provide/vod',
        name: '百度云资源'
    },

    // 从 https://github.com/qist/tvbox 同步的 CMS 源
    // ------------- 开始 -------------
    // "lziapi","ffzyapi","ffzytv","juliang"
    lziapi: {
        api: 'https://lzizy8.com/api.php/provide/vod',
        name: '量子',
    },
    ffzyapi: {
        api: 'https://api.ffzyapi.com/api.php/provide/vod',
        name: '非凡',
    },
    ffzytv: {
        api: 'https://ffzy.tv/api.php/provide/vod',
        name: '非凡2',
    },
    juliang: {
        api: 'https://api.juliang.live/api/provide/vod',
        name: '巨量 • 影视',
    },
    // ------------- 结束 -------------
    ukzy: { name: 'U酷资源', api: 'https://api.ukuapi88.com/api.php/provide/vod' },
    hongniu: { name: '红牛资源', api: 'https://www.hongniuzy3.com/api.php/provide/vod' },
    guangsu: { name: '光速资源', api: 'https://api.guangsuapi.com/api.php/provide/vod' },
    wujin: { name: '无尽资源', api: 'https://api.wujinapi.com/api.php/provide/vod' },
    youzhi: { name: '优质资源', api: 'https://api.yyzy-tv.vip/inc/apijson.php' },
    changzhang: { name: '厂长资源', api: 'https://api.changzhang.tv/api.php/provide/vod' },
    muji: { name: '母鸡资源', api: 'https://mujiziyuan00.com/api.php/provide/vod' },
    subo: { name: '速播资源', api: 'https://subocj.com/api.php/provide/vod' },
    haohua: { name: '豪华资源', api: 'https://hhzyapi.com/api.php/provide/vod' },
    jinying: { name: '金鹰资源', api: 'https://jyzyapi.com/provide/vod' },
    huya: { name: '虎牙资源', api: 'https://www.huyaapi.com/api.php/provide/vod' },
    // 下面是一些成人内容的API源，默认隐藏，使用本项目浏览黄色内容违背项目初衷
    // 互联网上传播的色情内容将人彻底客体化、工具化，是性别解放和人类平等道路上的巨大障碍。
    // 这些黄色影片是资本主义父权制压迫的最恶毒体现，它将暴力和屈辱商品化，践踏人的尊严，对受害者造成无法弥愈的伤害，并毒害社会关系。
    // 资本为了利润，不惜将最卑劣的剥削（包括对受害者和表演者的剥削）和暴力商品化，
    // 把性别剥削塑造成“性享受”麻痹观众的意识，转移我们对现实生活中矛盾和压迫的注意力。
    // 这些影片和背后的产业已经使数百万男女“下海”，出卖自己的身体，甚至以此为生计。
    // 而作为观众无辜吗？毫无疑问，他们促成了黄色产业链的再生产。
    // 我们提供此警告，是希望您能认清这些内容的本质——它们是压迫和奴役的工具，而非娱乐。
    ckzy: {
        api: 'https://www.ckzy1.com',
        name: 'CK资源',
        adult: true
    },
    jkun: {
        api: 'https://jkunzyapi.com',
        name: 'jkun资源',
        adult: true
    },
    bwzy: {
        api: 'https://api.bwzym3u8.com',
        name: '百万资源',
        adult: true
    },
    souav: {
        api: 'https://api.souavzy.vip',
        name: 'souav资源',
        adult: true
    },
    r155: {
        api: 'https://155api.com',
        name: '155资源',
        adult: true
    },
    lsb: {
        api: 'https://apilsbzy1.com',
        name: 'lsb资源',
        adult: true
    },
    huangcang: {
        api: 'https://hsckzy.vip',
        name: '黄色仓库',
        adult: true,
        detail: 'https://hsckzy.vip'
    },
    yutu: {
        api: 'https://yutuzy10.com',
        name: '玉兔资源',
        adult: true
    },

    // 下面是资源失效率高的API源，不建议使用
    // fczy: {
    //     api: 'https://api.fczy888.me/api.php/provide/vod',
    //     name: '蜂巢资源'
    // },
};

// 添加聚合搜索的配置选项
const AGGREGATED_SEARCH_CONFIG = {
    enabled: true,             // 是否启用聚合搜索
    timeout: 8000,            // 单个源超时时间（毫秒）
    maxResults: 10000,          // 最大结果数量
    parallelRequests: true,   // 是否并行请求所有源
    showSourceBadges: true    // 是否显示来源徽章
};

// 抽象API请求配置
const API_CONFIG = {
    search: {
        // 只拼接参数部分，不再包含 /api.php/provide/vod/
        path: '?ac=videolist&wd=',
        pagePath: '?ac=videolist&wd={query}&pg={page}',
        maxPages: 3, // 最大获取页数
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
            'Accept': 'application/json'
        }
    },
    detail: {
        // 只拼接参数部分
        path: '?ac=videolist&ids=',
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
            'Accept': 'application/json'
        }
    }
};

// 优化后的正则表达式模式
const M3U8_PATTERN = /\$https?:\/\/[^"'\s]+?\.m3u8/g;

// 添加自定义播放器URL
const CUSTOM_PLAYER_URL = 'player.html'; // 使用相对路径引用本地player.html

// 增加视频播放相关配置
const PLAYER_CONFIG = {
    autoplay: true,
    allowFullscreen: true,
    width: '100%',
    height: '600',
    timeout: 15000,  // 播放器加载超时时间
    filterAds: true,  // 是否启用广告过滤
    autoPlayNext: true,  // 默认启用自动连播功能
    adFilteringEnabled: true, // 默认开启分片广告过滤
    adFilteringStorage: 'adFilteringEnabled', // 存储广告过滤设置的键名
    nativePlayerEnabled: true, // 默认开启：iOS 上使用系统原生播放器替代 hls.js
    nativePlayerStorage: 'nativePlayerEnabled' // 存储原生播放器设置的键名
};

// 增加错误信息本地化
const ERROR_MESSAGES = {
    NETWORK_ERROR: '网络连接错误，请检查网络设置',
    TIMEOUT_ERROR: '请求超时，服务器响应时间过长',
    API_ERROR: 'API接口返回错误，请尝试更换数据源',
    PLAYER_ERROR: '播放器加载失败，请尝试其他视频源',
    UNKNOWN_ERROR: '发生未知错误，请刷新页面重试'
};

// 添加进一步安全设置
const SECURITY_CONFIG = {
    enableXSSProtection: true,  // 是否启用XSS保护
    sanitizeUrls: true,         // 是否清理URL
    maxQueryLength: 100,        // 最大搜索长度
    // allowedApiDomains 不再需要，因为所有请求都通过内部代理
};

// 添加多个自定义API源的配置
const CUSTOM_API_CONFIG = {
    separator: ',',           // 分隔符
    maxSources: 5,            // 最大允许的自定义源数量
    testTimeout: 5000,        // 测试超时时间(毫秒)
    namePrefix: 'Custom-',    // 自定义源名称前缀
    validateUrl: true,        // 验证URL格式
    cacheResults: true,       // 缓存测试结果
    cacheExpiry: 5184000000,  // 缓存过期时间(2个月)
    adultPropName: 'isAdult' // 用于标记成人内容的属性名
};

// 隐藏内置黄色采集站API的变量
const HIDE_BUILTIN_ADULT_APIS = false;
