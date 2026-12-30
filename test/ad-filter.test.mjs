import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import '../js/m3u8-ad-filter.js';

const base = 'https://cdn.test/path/main.m3u8';
const proxy = url => '/proxy/' + encodeURIComponent(url);
const list = names => '#EXTM3U\n' + names.map(n => '#EXTINF:5,\n' + n).join('\n') + '\n#EXT-X-ENDLIST';
const main = ['s01.ts','s02.ts','s03.ts','s04.ts'];
const inserted = list([...main.slice(0,2),'s91.ts?token=x','s92.ts',...main.slice(2)]);
const clean = text => globalThis.LibreTVAdFilter.sanitizeMediaPlaylist(text, base);
const player = readFileSync(new URL('../js/player.js', import.meta.url), 'utf8');

test('同目录短插播移除后正片连续，重复过滤不改变输出', () => {
    const result = clean(inserted);
    assert.equal(result.removedDuration, 10);
    assert.deepEqual(globalThis.LibreTVAdFilter.parsePlaylist(result.text).segments.map(s=>s.uri), main);
    assert.match(result.text, /#EXT-X-DISCONTINUITY/);
    assert.equal(clean(result.text).text, result.text);
});

test('识别代理后的异域广告，保留原始签名和正常跨 CDN 连号', () => {
    const urls = main.map(n=>proxy(new URL(n+'?sig=a%2Fb', base).href));
    const ad = proxy('https://other.test/clip.ts');
    const result = clean(list([...urls, ad]));
    assert.deepEqual(result.removed.map(s=>s.uri), [ad]);
    assert.ok(result.text.includes(urls[0]));
    const normal = list([...urls, proxy('https://other.test/s05.ts')]);
    assert.equal(clean(normal).text, normal);
});

test('主列表、单纯跳号、过长插播原样保留', () => {
    for (const text of ['#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=10\na.m3u8',
        list(['1.ts','2.ts','5.ts','6.ts','7.ts']), inserted.replace('5,\ns91','130,\ns91')]) {
        assert.equal(clean(text).text, text);
    }
});

test('hls.js 过滤直连清单并保留回调参数，关闭过滤时透传', () => {
    class Loader {
        load(ctx, config, callbacks) {
            callbacks.onSuccess({data: inserted, url: base}, {}, ctx, 'network');
        }
    }
    for (const enabled of [true,false]) {
        const Custom = vm.runInNewContext(player.slice(player.indexOf('class CustomHlsJsLoader'), player.indexOf('// 显示错误', player.indexOf('function filterAdsFromM3U8'))) + '\nCustomHlsJsLoader', {
            Hls:{DefaultConfig:{loader:Loader}}, VIDEO_PROXY_ENABLED:false, adFilteringEnabled:enabled,
            LibreTVAdFilter:globalThis.LibreTVAdFilter
        });
        for (const type of ['manifest','level','audioTrack']) {
            let result;
            new Custom().load({type,url:base},{},{onSuccess(response, stats, ctx, details) {
                assert.equal(details,'network');
                result=response.data;
            }});
            assert.equal(result,enabled ? clean(inserted).text : inserted);
        }
    }
});

test('原生 HLS 优先代理，失败只重试一次，已有代理不嵌套', () => {
    const setup = vm.runInNewContext(player.slice(player.indexOf('function setupNativeHls('), player.indexOf('// 过滤可疑'))+'\nsetupNativeHls',
        {URL, location:new URL('https://local.test/player.html'), PROXY_URL:'/proxy/', VIDEO_PROXY_ENABLED:true, adFilteringEnabled:true});
    const video = Object.assign(new EventTarget(), {load(){},async play(){}});
    setup(video,base,true);
    assert.equal(video.src,proxy(base));
    video.dispatchEvent(new Event('error'));
    assert.equal(video.src,base);
    setup(video,proxy(base),true);
    video.dispatchEvent(new Event('error'));
    assert.equal(video.src,proxy(base));
});

test('非数字文件名在主备 CDN 反复轮换时保留正片', () => {
    const text = list(['a.ts','b.ts','https://b.test/c.ts','d.ts','e.ts','f.ts','g.ts','https://b.test/h.ts','i.ts','j.ts']);
    assert.equal(clean(text).text, text);
});

test('Node 代理先删除异域广告再改写分片，客户端再次过滤不改变清单', () => {
    const server = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
    const rewrite = vm.runInNewContext(server.slice(server.indexOf('function m3u8BaseUrl'), server.indexOf('// 代理路由')) + '\nprocessM3u8Content', {
        URL, LibreTVAdFilter:globalThis.LibreTVAdFilter, AD_FILTER_ENABLED:true, AD_MAX_BLOCK_SECONDS:120,
        log(){}, toProxyUrl:(origin,url)=>origin+proxy(url)
    });
    const result = rewrite(base,list(['https://other.test/clip.ts', ...main]),'https://local.test');
    assert.doesNotMatch(result,/other.test/);
    for (const name of main) assert.ok(result.includes(proxy(new URL(name,base).href)));
    assert.equal(clean(result).text,result);
});

test('iOS 原生设置优先于广告过滤，直连与代理均不启动 hls.js', () => {
    const selection = player.slice(player.indexOf('    const rawProxy ='), player.indexOf("    document.getElementById('playbackControls').hidden"));
    const branch = player.slice(player.indexOf('m3u8: function (video, url) {'), player.indexOf('// 清理之前的HLS实例', player.indexOf('m3u8: function (video, url) {')));
    const helper = player.slice(player.indexOf('function setupNativeHls('), player.indexOf('// 过滤可疑'));
    for (const [raw, proxyEnabled, filter, expected] of [
        [false,true,true,proxy(base)], [true,true,true,base],
        [false,false,true,base], [false,true,false,base]
    ]) {
        const video = Object.assign(new EventTarget(), {removeAttribute() {}});
        const env = {
            URL, video, base, isIOSDevice:true, nativePlayerEnabled:true, Hls:{isSupported:()=>true},
            document:{documentElement:{dataset:{rawProxy:String(raw)}}},
            location:new URL('https://local.test/player.html'), PROXY_URL:'/proxy/',
            VIDEO_PROXY_ENABLED:proxyEnabled, adFilteringEnabled:filter
        };
        vm.runInNewContext(selection + helper + '\n({' + branch + 'throw Error("进入 hls.js"); }}).m3u8(video, base)', env);
        assert.equal(video.src,expected);
    }
});
