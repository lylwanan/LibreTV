import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

function storage() {
    const values = new Map();
    return {
        getItem: key => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, String(value)),
        removeItem: key => values.delete(key)
    };
}

test('返回列表恢复结果和位置，主动重搜、配置变化或缓存损坏时请求接口', async () => {
    const localStorage = storage();
    const sessionStorage = storage();
    let requests = 0;
    function openPage() {
        const events = {};
        const elements = {};
        const context = vm.createContext({
            localStorage, sessionStorage, URLSearchParams, AbortController, setTimeout, clearTimeout,
            API_SITES: { a: { api: '/a', name: 'A' }, b: { api: '/b', name: 'B' } },
            API_CONFIG: { search: { path: '?q=', maxPages: 1 } }, PROXY_URL: '',
            document: {
                addEventListener() {},
                getElementById: id => elements[id] ??= { classList: { add() {}, remove() {} } }
            },
            location: { pathname: '/s=abc' },
            history: { pushState() {}, replaceState() {} },
            addEventListener: (name, fn) => events[name] = fn,
            requestAnimationFrame: fn => fn(),
            scrollTo: (_, y) => context.scrollY = y,
            showLoading() {}, hideLoading() {}, saveSearchHistory() {},
            fetch: async () => {
                requests++;
                return { ok: true, json: async () => ({ list: [{ vod_id: 1, vod_name: 'abc' }] }) };
            }
        });
        context.window = context;
        for (const file of ['search-utils', 'app', 'index-page']) {
            vm.runInContext(readFileSync(new URL('../js/' + file + '.js', import.meta.url), 'utf8'), context);
        }
        context.document.getElementById('searchInput').value = context.getSearchKeyword();
        return { context, events, elements };
    }

    const first = openPage();
    await first.context.search();
    assert.equal(requests, 2);
    first.context.scrollY = 560;
    first.events.pagehide();
    const back = openPage();
    await back.context.search({ fromUrl: true });
    assert.equal(requests, 2);
    assert.equal(back.context.scrollY, 560);
    assert.equal(back.elements.searchResultsCount.textContent, 2);
    assert.equal(back.elements.results.innerHTML, first.elements.results.innerHTML);
    await back.context.search();
    assert.equal(requests, 4);
    localStorage.setItem('selectedAPIs', '["a"]');
    await openPage().context.search({ fromUrl: true });
    assert.equal(requests, 5);
    sessionStorage.setItem('lastSearchResults', '{');
    await openPage().context.search({ fromUrl: true });
    assert.equal(requests, 6);
});
