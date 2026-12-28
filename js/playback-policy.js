function playbackPolicy() {
    const mode = document.getElementById('fragmentRoute');
    const prefetch = document.getElementById('prefetch');
    mode.value = localStorage.getItem('fragmentRoute') || 'auto';
    if (!mode.value) mode.value = 'auto';
    if (!VIDEO_PROXY_ENABLED) mode.value = 'direct';
    prefetch.checked = localStorage.getItem('prefetch') !== 'off';
    return {
        mode: VIDEO_PROXY_ENABLED ? mode.value : 'direct',
        prefetch: prefetch.checked,
        ahead() {
            const video = this.hls?.media;
            if (!video) return 0;
            for (let i = 0; i < video.buffered.length; i++) {
                if (video.buffered.start(i) <= video.currentTime + 0.1 && video.buffered.end(i) > video.currentTime)
                    return video.buffered.end(i) - video.currentTime;
            }
            return 0;
        }
    };
}

function monitorPlayback(hls, video, policy) {
    policy.hls = hls;
    hls.playbackPolicy = policy;
    const mode = document.getElementById('fragmentRoute');
    const prefetch = document.getElementById('prefetch');
    const info = document.getElementById('playbackStats');
    const message = document.getElementById('bufferState');
    const listeners = new AbortController();
    const on = (target, event, handler) => target.addEventListener(event, handler, { signal: listeners.signal });
    let started = false, stalls = 0, elapsed = 0, waitingSince = null;
    let goal = 8, since = performance.now();
    function finishWait() {
        if (waitingSince !== null) elapsed += performance.now() - waitingSince;
        waitingSince = null;
    }
    function reset() {
        policy.cancel();
        finishWait();
        goal = 0;
        message.textContent = '';
    }
    on(mode, 'change', () => {
        policy.mode = mode.value;
        localStorage.setItem('fragmentRoute', mode.value);
        policy.cancel();
        if (!goal) message.textContent = '新线路从下一次分片请求生效';
    });
    on(prefetch, 'change', () => {
        policy.prefetch = prefetch.checked;
        localStorage.setItem('prefetch', prefetch.checked ? 'on' : 'off');
        if (!policy.prefetch) policy.cancel();
    });
    on(video, 'seeking', () => {
        policy.cancel();
        finishWait();
        since = performance.now();
    });
    on(video, 'playing', () => {
        started = true;
        finishWait();
        goal = 0;
        message.textContent = '';
    });
    on(video, 'waiting', () => {
        if (!started || video.paused || video.seeking || video.ended || policy.testing || goal ||
            policy.ahead() > 0.5 || hls.levels[hls.loadLevel]?.details?.live) return;
        stalls++;
        waitingSince = since = performance.now();
        goal = 6;
        video.pause();
    });
    policy.suspend = () => {
        const playing = !video.paused || !!goal;
        reset();
        policy.testing = true;
        return playing;
    };
    function tick() {
        if (policy.testing) return;
        const now = performance.now();
        const ahead = policy.ahead();
        if (goal) {
            const remaining = Number.isFinite(video.duration) ? video.duration - video.currentTime : Infinity;
            const target = Math.min(goal, Math.max(0.1, remaining - 0.2));
            const live = hls.levels[hls.loadLevel]?.details?.live;
            message.textContent = `缓冲中 ${ahead.toFixed(1)} / ${target.toFixed(1)} 秒`;
            if (!video.seeking && (ahead >= target || live || (ahead > 0 && now - since > 20000))) {
                goal = 0;
                message.textContent = '';
                video.play().catch(() => {
                    finishWait();
                    message.textContent = '请点击播放';
                });
            }
        }
        const s = policy.sample;
        if (s && message.textContent.startsWith('新线路') && (mode.value === 'auto' ||
            (mode.value === 'direct' ? s.route === '直连' : s.route === '代理'))) message.textContent = '';
        const speed = s?.seconds > 0 ? s.bytes * 8 / s.seconds / 1e6 : 0;
        const rate = s ? s.bytes * 8 / s.duration / 1e6 : 0;
        const delay = elapsed + (waitingSince === null ? 0 : now - waitingSince);
        info.textContent = [
            `${s?.route || '等待分片'} · ${video.videoWidth || 0} × ${video.videoHeight || 0} · 已缓冲 ${ahead.toFixed(1)} 秒`,
            `最近一片下载 ${speed.toFixed(2)} Mbps · 码率 ${rate.toFixed(2)} Mbps · 耗时 ${s?.seconds.toFixed(2) || '—'} 秒`,
            s?.route === '代理' ? `单片速度占 3 Mbps 出口的 ${Math.round(speed / 3 * 100)}%（估算）` : '',
            `卡顿 ${stalls} 次 · 累计 ${(delay / 1000).toFixed(1)} 秒`
        ].filter(Boolean).join('\n');
    }
    const timer = setInterval(tick, 250);
    hls.on(Hls.Events.DESTROYING, () => {
        clearInterval(timer);
        listeners.abort();
        reset();
    });
}
