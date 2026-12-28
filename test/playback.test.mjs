import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { TVBOX_SITES, toProxyUrl } from '../tvbox-sites.mjs';

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

function playback() {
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
        URL, XMLHttpRequest, performance, console,
        setTimeout(fn, ms) { if (ms < 5000) probe = fn; },
        clearTimeout() {},
    });
    env.self = env;
    vm.runInContext(source('libs/hls.min.js'), env);
    const Loader = vm.runInContext(source('js/fragment-loader.js') + '\ncreateFragmentLoader()', env);
    const events = [];
    function load(url = 'https://cdn.test/1.ts') {
        const loader = new Loader(env.Hls.DefaultConfig);
        loader.load({ url, responseType: 'arraybuffer', rangeStart: 1, rangeEnd: 101 },
            { loadPolicy: { maxTimeToFirstByteMs: 10000, maxLoadTimeMs: 120000 } },
            Object.fromEntries(['onProgress','onSuccess','onError','onTimeout','onAbort']
                .map(name => [name, () => events.push(name)])));
        return loader;
    }
    return { load, events, requests, probe: () => probe() };
}

test('slow proxy loses once, then direct route is reused with byte ranges', () => {
    const p = playback();
    const loader = p.load();
    p.probe();
    assert.match(p.requests[0].url, /^\/proxy\//);
    assert.equal(p.requests[1].url, 'https://cdn.test/1.ts');
    assert.equal(p.requests[1].Range, 'bytes=1-100');
    p.requests[1].finish(206);
    assert.ok(p.requests[0].cancelled);
    assert.equal(loader.stats.loaded, 100);
    assert.equal(loader.stats.aborted, false);
    assert.deepEqual(p.events, ['onProgress','onSuccess']);
    p.load();
    assert.equal(p.requests[2].url, 'https://cdn.test/1.ts');
});

test('one failed route does not discard an in-flight download', () => {
    const p = playback();
    p.load();
    p.probe();
    p.requests[1].finish(403);
    p.requests[0].finish(200);
    assert.deepEqual(p.events, ['onProgress','onSuccess']);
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
    const loader = p.load();
    p.probe();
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

test('new default sources match TVBox and preserve manual choices', () => {
    const sites = vm.runInNewContext(source('js/config.js') + '\nAPI_SITES');
    const code = source('js/app.js').split('let customAPIs')[0];
    const storage = new Map();
    const localStorage = { getItem: k => storage.get(k), setItem: (k,v) => storage.set(k,v) };
    const previous = vm.runInNewContext(code.split('const defaultAPIs')[0] + 'previousDefaults');
    storage.set('selectedAPIs', JSON.stringify(previous));
    vm.runInNewContext(code, { localStorage });
    const selected = JSON.parse(storage.get('selectedAPIs'));
    assert.equal(selected.length, 17);
    for (const key of selected.slice(previous.length)) {
        assert.equal(TVBOX_SITES.find(s => s.key === key).api, sites[key].api);
    }
    storage.set('selectedAPIs', JSON.stringify(previous));
    vm.runInNewContext(code, { localStorage });
    assert.equal(storage.get('selectedAPIs'), JSON.stringify(previous));
    storage.clear();
    storage.set('selectedAPIs', '["custom_0"]');
    vm.runInNewContext(code, { localStorage });
    assert.equal(storage.get('selectedAPIs'), '["custom_0"]');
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
