(() => {
    const el = id => document.getElementById(id);
    const dialog = el('routeDialog');
    const run = el('routeRun');
    const status = el('routeStatus');
    const rows = el('routeRows');
    const result = el('routeResult');
    let active, resume;

    function samples(hls) {
        const level = hls?.levels?.[hls.currentLevel] ?? hls?.levels?.[hls.loadLevel];
        const fragments = level?.details?.fragments || [];
        const usable = fragments.filter(f => f.duration > 0 && !f.gap &&
            /^https?:\/\//i.test(f.url) && !f.url.startsWith(location.origin + PROXY_URL));
        // 优先取尚未缓存的分片，避免播放预加载让某条线路占优。
        const video = hls?.media;
        const end = video?.buffered.length ? video.buffered.end(video.buffered.length - 1) : 0;
        const future = usable.filter(f => f.start >= end);
        const pool = future.length >= 6 ? future : usable;
        const count = Math.min(pool.length, 6);
        return Array.from({ length: count }, (_, i) => pool[Math.floor((i + 0.5) * pool.length / count)]);
    }

    async function measure(f, proxy, signal) {
        if (!proxy && location.protocol === 'https:' && f.url.startsWith('http:')) {
            return { error: '混合内容' };
        }
        const controller = new AbortController();
        const cancel = () => controller.abort();
        signal.addEventListener('abort', cancel);
        const timeout = setTimeout(cancel, 30000);
        const range = f.byteRange?.length === 2;
        const start = performance.now();
        try {
            const response = await fetch(proxy ? PROXY_URL + encodeURIComponent(f.url) : f.url, {
                signal: controller.signal, cache: 'no-store',
                headers: range ? { Range: `bytes=${f.byteRange[0]}-${f.byteRange[1] - 1}` } : {},
            });
            if (!response.ok) return { error: 'HTTP ' + response.status };
            if (range && response.status !== 206) return { error: '范围无效' };
            if (/text\/html|application\/json/i.test(response.headers.get('content-type'))) return { error: '非视频' };
            const bytes = (await response.arrayBuffer()).byteLength;
            if (!bytes || (range && bytes !== f.byteRange[1] - f.byteRange[0])) return { error: '长度异常' };
            return { bytes, seconds: (performance.now() - start) / 1000 };
        } catch {
            return { error: controller.signal.aborted ? '超时' : '网络错误' };
        } finally {
            clearTimeout(timeout);
            signal.removeEventListener('abort', cancel);
            controller.abort();
        }
    }

    function summarize(pairs) {
        const valid = pairs.filter(p => p[0].bytes && p[0].bytes === p[1].bytes);
        if (!valid.length) return '没有可比较的完整分片，请查看上方错误。';
        const totals = [0, 1].map(i => valid.reduce((sum, p) => sum + p[i].seconds, 0));
        const bits = valid.reduce((sum, p) => sum + p[0].bytes * 8, 0);
        const lines = [`有效配对 ${valid.length}/${pairs.length}，仅统计两边均成功且大小相同的分片。`];
        for (const i of [0, 1]) {
            const slow = valid.filter(p => p[i].seconds > p.duration).length;
            lines.push(`${i ? '代理' : '直连'}  ${(bits / totals[i] / 1e6).toFixed(2)} Mbps，${slow} 片超过片长`);
        }
        return lines.join('\n');
    }

    el('routeTest').onclick = () => {
        rows.replaceChildren();
        result.textContent = '';
        run.textContent = '开始测速';
        run.disabled = !samples(currentHls).length;
        status.textContent = run.disabled ? '请先用 hls.js 播放正片。iOS 请关闭系统原生播放器后重试。' : '';
        dialog.showModal();
    };
    dialog.onclose = () => {
        active?.abort();
        active = null;
        resume?.();
        resume = null;
    };
    run.onclick = async () => {
        if (active) return active.abort();
        const hls = currentHls;
        const list = samples(hls);
        if (!list.length) return;
        const video = hls.media;
        if (!resume) {
            const playing = hls.playbackPolicy?.suspend() ?? !video.paused;
            video.pause();
            hls.stopLoad();
            resume = () => {
                if (currentHls !== hls || !hls.media) return;
                if (hls.playbackPolicy) hls.playbackPolicy.testing = false;
                hls.startLoad(video.currentTime);
                if (playing) video.play().catch(() => {});
            };
        }
        const task = active = new AbortController();
        run.textContent = '停止测速';
        rows.replaceChildren();
        result.textContent = '';
        const pairs = [];
        try {
            for (const [i, f] of list.entries()) {
                const row = rows.insertRow();
                row.insertCell().textContent = f.duration.toFixed(2) + ' 秒';
                const cells = [row.insertCell(), row.insertCell()];
                const pair = { duration: f.duration };
                for (const index of (i % 2 ? [1, 0] : [0, 1])) {
                    status.textContent = `第 ${i + 1}/${list.length} 片 · ${index ? '本站代理' : '本机直连'}`;
                    const data = await measure(f, index, task.signal);
                    if (task.signal.aborted) return;
                    pair[index] = data;
                    cells[index].textContent = data.error || data.seconds.toFixed(2) + ' 秒';
                    if (data.seconds > f.duration) cells[index].style.color = '#fbbf24';
                }
                pairs.push(pair);
                result.textContent = summarize(pairs);
            }
        } finally {
            if (active === task) {
                status.textContent = task.signal.aborted ? '已停止' : '测速完成';
                active = null;
                run.textContent = '重新测速';
            }
        }
    };
})();
