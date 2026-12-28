import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { TVBOX_SITES, toProxyUrl } from '../tvbox-sites.mjs';

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

function playback(mode = 'auto', ahead = 10) {
    const fragments = [1,2,3].map(sn => ({ sn, level: 0, type: 'main', duration: 2, url: 'https://cdn.test/' + sn + '.ts' }));
    const policy = { mode, ahead: () => ahead, prefetch: true, hls: {levels:[{ details: { fragments, startSN: 1 } }]} };
    const requests = [];
    let probe;
    class XMLHttpRequest {
        open(method, url) { this.url = url; this.readyState = 1; }
        send() { requests.push(this); }
        abort() { this.cancelled = true; }
        setRequestHeader(name, value) { this[name] = value; }
        finish(status) {
            this.status = status;
            this.readyState = 4;
            this.response = new ArrayBuffer(100);
            this.onreadystatechange?.();
        }
    }
    const env = vm.createContext({
        location: new URL('https://local.test/player.html'), PROXY_URL: '/proxy/',
        URL, XMLHttpRequest, performance, console, policy,
        setTimeout(fn, ms) { if (ms < 5000) probe = fn; },
        clearTimeout() {},
    });
    env.self = env;
    vm.runInContext(source('libs/hls.min.js'), env);
    const Loader = vm.runInContext(source('js/fragment-loader.js') + '\ncreateFragmentLoader(policy)', env);
    const events = [];
    function load(frag) {
        const loader = new Loader(env.Hls.DefaultConfig);
        loader.load({ url: frag?.url || fragments[0].url, frag, responseType: 'arraybuffer', rangeStart: frag ? 0 : 1, rangeEnd: frag ? 0 : 101 },
            { loadPolicy: { maxTimeToFirstByteMs: 10000, maxLoadTimeMs: 120000 } },
            Object.fromEntries(['onProgress','onSuccess','onError','onTimeout','onAbort']
                .map(name => [name, () => events.push(name)])));
        return loader;
    }
    return { load, events, requests, fragments, policy, probe: () => probe?.() };
}

test('auto only falls back after proxy failure and preserves ranges', () => {
    const p = playback();
    const loader = p.load();
    p.probe();
    assert.equal(p.requests.length, 1);
    assert.match(p.requests[0].url, /^\/proxy\//);
    p.requests[0].finish(502);
    assert.equal(p.requests[1].url, 'https://cdn.test/1.ts');
    assert.equal(p.requests[1].Range, 'bytes=1-100');
    p.requests[1].finish(206);
    assert.equal(loader.stats.loaded, 100);
    assert.equal(loader.stats.aborted, false);
    assert.deepEqual(p.events, ['onProgress','onSuccess']);
    p.load();
    assert.equal(p.requests[2].url, 'https://cdn.test/1.ts');
});

test('manual routes never fall back', () => {
    for (const mode of ['proxy', 'direct']) {
        const p = playback(mode);
        p.load();
        assert.equal(p.requests[0].url.startsWith('/proxy/'), mode === 'proxy');
        p.requests[0].finish(403);
        assert.equal(p.requests.length, 1);
        assert.deepEqual(p.events, ['onError']);
    }
});

for (const completed of [true, false]) {
    test('reuse one prefetched fragment, completed=' + completed, () => {
        const p = playback();
        p.load(p.fragments[0]);
        p.probe();
        p.requests[0].finish(200);
        if (completed) p.requests[1].finish(200);
        assert.equal(p.events.length, 2);
        const next = p.load(p.fragments[1]);
        if (!completed) p.requests[1].finish(200);
        assert.equal(p.requests.length, 2);
        assert.equal(next.stats.loaded, 100);
        assert.equal(p.events.length, 4);
    });
}

test('avoid prefetch on low buffer', () => {
    const p = playback('auto', 4);
    p.load(p.fragments[0]);
    p.probe();
    assert.equal(p.requests.length, 1);
});

test('both failures report one error, without a third request', () => {
    const p = playback();
    p.load();
    p.requests[0].finish(502);
    p.requests[1].finish(403);
    p.probe();
    assert.deepEqual(p.events, ['onError']);
    assert.equal(p.requests.length, 2);
});

test('seek cancels both downloads', () => {
    const p = playback();
    const loader = p.load(p.fragments[0]);
    p.probe();
    assert.equal(p.requests.length, 2);
    loader.abort();
    assert.ok(p.requests.every(r => r.cancelled));
    assert.deepEqual(p.events, ['onAbort']);
});

test('master playlist retains audio and both quality levels', () => {
    const code = source('server.mjs');
    const rewrite = vm.runInNewContext(code.slice(code.indexOf('function m3u8BaseUrl'), code.indexOf('// 代理路由')) +
        '\nprocessM3u8Content', { URL, toProxyUrl, AD_FILTER_ENABLED: false });
    const output = rewrite('https://cdn.test/path/master.m3u8',
        '#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,URI="/audio.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=100\nlow.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=200\nhigh.m3u8', 'https://local.test');
    for (const path of ['audio.m3u8','path/low.m3u8','path/high.m3u8']) {
        assert.ok(output.includes(toProxyUrl('https://local.test', 'https://cdn.test/' + path)));
    }
});

test('web and TVBox have matching endpoints for all 24 default sources', () => {
    const sites = vm.runInNewContext(source('js/config.js') + '\nAPI_SITES');
    const regular = Object.keys(sites).filter(k => !sites[k].adult);
    assert.equal(regular.length, 24);
    assert.equal(new Set(regular.map(k => sites[k].api)).size, regular.length);
    for (const key of regular) {
        assert.equal(TVBOX_SITES.find(s => s.key === key)?.api, sites[key].api);
    }
});

test('migrate the two legacy default lists once, preserving custom selections', () => {
    const code = source('js/config.js') + '\n' + source('js/app.js').split('let customAPIs')[0];
    const storage = new Map();
    const localStorage = { getItem: k => storage.get(k), setItem: (k,v) => storage.set(k,v) };
    const original = 'dyttzy bfzy ffzy zy360 iqiyi jisu mdzy zuid baidu lziapi ffzyapi ffzytv juliang'.split(' ');
    const previous = [...original, 'ukzy', 'guangsu', 'hongniu', 'wujin'];
    function load(selected) {
        if (selected) storage.set('selectedAPIs', JSON.stringify(selected));
        vm.runInNewContext(code, { localStorage });
        return JSON.parse(storage.get('selectedAPIs'));
    }
    const defaults = load();
    assert.equal(defaults.length, 24);
    assert.ok(defaults.includes('youzhi'));
    storage.clear();
    assert.deepEqual(load(original), defaults);
    storage.clear();
    storage.set('sourcesMigrated20261228', '1');
    assert.deepEqual(load(previous), defaults);
    assert.deepEqual(load(previous), previous);
    for (const selection of [original, [], ['custom_0', 'ukzy']]) {
        storage.clear();
        storage.set('sourcesMigrated20261228', '1');
        assert.deepEqual(load(selection), selection);
    }
});

test('prefer one HLS group over web players and preserve episode order and signed URLs', () => {
    const ctx = vm.createContext({ window: {} });
    vm.runInContext(source('js/api.js'), ctx);
    const parse = raw => Array.from(ctx.extractEpisodes(raw));
    const web = 'https://example.com/player/1';
    const first = 'https://video.example.com/1.m3u8?token=abc&ts=123';
    const second = 'https://video.example.com/2.M3U8';
    const groups = ['正片$' + web, '01$' + first + '#02$' + second, '备用$' + first];
    assert.deepEqual(parse(groups.join('$$$')), [first, second]);
    assert.deepEqual(parse(first), [first]);
    assert.deepEqual(parse(groups[0]), [web]);
    assert.deepEqual(parse(null), []);
});

test('route test isolates playback, alternates routes and excludes failed pairs', async () => {
    const requests = [];
    const actions = [];
    const elements = {};
    const document = { getElementById(id) {
        return elements[id] ??= { showModal() {}, replaceChildren() {}, insertRow: () => ({ insertCell: () => ({ style: {} }) }) };
    }};
    const currentHls = {
        currentLevel: 0, levels: [{ details: { fragments: Array.from({ length: 6 }, (_, i) =>
            ({ url: 'https://cdn.test/' + i, duration: 3, start: i * 3, byteRange: [1, 101] })) } }],
        media: { buffered: { length: 0 }, paused: false, pause: () => actions.push('pause'),
            play: async () => actions.push('play') },
        stopLoad: () => actions.push('stop'), startLoad: () => actions.push('start'),
    };
    let time = 0;
    vm.runInNewContext(source('js/route-benchmark.js'), {
        document, currentHls, AbortController, setTimeout, clearTimeout, PROXY_URL: '/proxy/',
        location: new URL('https://local.test'), performance: { now: () => time },
        async fetch(url, opts) {
            requests.push([url, opts.headers.Range, opts.cache]);
            time += url.startsWith('/') ? 1000 : 4000;
            if (requests.length === 5) throw new TypeError();
            return new Response(new Uint8Array(100), { status: 206 });
        },
    });
    elements.routeTest.onclick();
    await elements.routeRun.onclick();
    assert.equal(requests.length, 12);
    assert.deepEqual(requests.map(r => r[0].startsWith('/')).slice(0,4), [false,true,true,false]);
    assert.ok(requests.every(r => r[1] === 'bytes=1-100' && r[2] === 'no-store'));
    assert.match(elements.routeResult.textContent, /有效配对 5\/6/);
    assert.match(elements.routeResult.textContent, /直连.*5 片超过片长/);
    assert.match(elements.routeResult.textContent, /代理.*0 片超过片长/);
    elements.routeDialog.onclose();
    assert.deepEqual(actions, ['pause','stop','start','play']);
});

function bufferSession(duration = 60) {
    const elements = {};
    const document = { getElementById(id) { return elements[id] ??= new EventTarget(); } };
    const localStorage = { getItem() { return null; } };
    let tick, now = 0, ahead = 0;
    const video = Object.assign(new EventTarget(), {
        paused: true, currentTime: 0, duration,
        buffered: { length: 1, start: () => 0, end: () => ahead },
        async play() { this.paused = false; this.dispatchEvent(new Event('playing')); },
        pause() { this.paused = true; }
    });
    const hls = { media: video, levels: [], on() {} };
    const env = vm.createContext({ document, localStorage, video, hls, VIDEO_PROXY_ENABLED: true,
        AbortController, performance: { now: () => now }, Hls: { Events: {} },
        setInterval(fn) { tick = fn; } });
    vm.runInContext(source('js/playback-policy.js') +
        '\nconst policy = playbackPolicy(); policy.cancel = () => {}; monitorPlayback(hls, video, policy)', env);
    return { video, hls, elements, update(seconds, ms = 250) { ahead = seconds; now += ms; tick(); } };
}

test('start at 8s, recover at 6s and count only genuine stalls', () => {
    const p = bufferSession();
    p.update(7);
    assert.ok(p.video.paused);
    p.update(8);
    assert.ok(!p.video.paused);
    p.update(0);
    p.video.dispatchEvent(new Event('waiting'));
    p.update(5);
    assert.ok(p.video.paused);
    p.update(6);
    assert.ok(!p.video.paused);
    assert.match(p.elements.playbackStats.textContent, /卡顿 1 次/);
    p.video.pause();
    p.video.dispatchEvent(new Event('waiting'));
    p.update(9);
    assert.ok(p.video.paused);
});

test('short clips and slow startup escape the normal threshold', () => {
    const short = bufferSession(3);
    short.update(2.95);
    assert.ok(!short.video.paused);
    const slow = bufferSession();
    slow.update(2, 21000);
    assert.ok(!slow.video.paused);
});

test('benchmark suspension prevents automatic startup', () => {
    const p = bufferSession();
    assert.ok(p.hls.playbackPolicy.suspend());
    p.update(10);
    assert.ok(p.video.paused);
});
