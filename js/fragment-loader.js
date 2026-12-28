// 每个播放器最多保留一个待接管的主视频分片。只预取普通点播分片。
function createFragmentLoader(policy) {
    const Loader = Hls.DefaultConfig.loader;
    let pending, timer;
    const directUntil = new Map();

    function cancel() {
        clearTimeout(timer);
        pending?.loader.destroy();
        pending = null;
    }
    policy.cancel = cancel;

    function schedule(context, config, settings) {
        const frag = context.frag;
        if (frag?.type !== 'main' || context.part) return;
        clearTimeout(timer);
        if (!policy.prefetch || !Number.isInteger(frag.sn) || policy.ahead() < 6) return;
        const details = policy.hls.levels[frag.level]?.details;
        if (!details || details.live || policy.hls.audioTracks?.some(track => track.url)) return;
        const next = details.fragments[frag.sn - details.startSN + 1];
        if (!next || next.sn !== frag.sn + 1 || next.gap || next.byteRange?.length ||
            next.cc !== frag.cc || next.url === frag.url || !/^https?:\/\//i.test(next.url)) return;
        // 先给当前片独占带宽。下一片提前被正常请求时，新的 schedule 会清除此计时器。
        timer = setTimeout(() => {
            if (pending || !policy.prefetch || policy.ahead() < 6 || policy.testing) return;
            const job = pending = new FragmentLoader(settings);
            job.load({ ...context, frag: next, url: next.url, rangeStart: 0, rangeEnd: 0,
                headers: {} }, config, null);
        }, 800);
    }

    class FragmentLoader {
        constructor(settings) {
            this.settings = settings;
            this.loader = new Loader(settings);
            this.stats = this.loader.stats;
        }

        load(context, config, callbacks) {
            this.context = context;
            this.callbacks = callbacks;
            if (callbacks && context.frag?.type === 'main') {
                const job = pending;
                if (job && job.context.frag === context.frag && job.context.url === context.url &&
                    !context.part && !context.rangeEnd) {
                    pending = null;
                    this.loader.destroy();
                    this.adopted = job;
                    job.callbacks = callbacks;
                    job.context = context;
                    job.stats = Object.assign(this.stats, job.stats);
                    schedule(context, config, this.settings);
                    if (job.result) job.deliver(...job.result);
                    return;
                }
                cancel();
                schedule(context, config, this.settings);
            }
            const url = new URL(context.url, location.href);
            const proxied = url.origin === location.origin && url.pathname.startsWith(PROXY_URL);
            const fixed = proxied || !/^https?:$/.test(url.protocol);
            const mode = policy.mode;
            const direct = mode === 'direct' || (mode === 'auto' && directUntil.get(url.origin) > Date.now());
            const start = (useDirect, retry) => {
                const request = { ...context, url: fixed || useDirect ? context.url : PROXY_URL + encodeURIComponent(context.url) };
                const fail = (type, args) => {
                    if (!this.callbacks) {
                        if (pending === this) cancel();
                        return;
                    }
                    if (!retry && mode === 'auto' && !fixed &&
                        (useDirect || location.protocol !== 'https:' || url.protocol === 'https:')) {
                        this.loader.destroy();
                        this.loader = new Loader(this.settings);
                        start(!useDirect, true);
                        return;
                    }
                    if (context.frag?.type === 'main') cancel();
                    this.callbacks[type](...args);
                };
                this.loader.load(request, { ...config }, {
                    onSuccess: (response, stats, ctx, xhr) => {
                        if (retry) directUntil.set(url.origin, useDirect ? Date.now() + 30000 : 0);
                        Object.assign(this.stats, stats);
                        const result = [response, xhr, proxied || (!fixed && !useDirect) ? '代理' : '直连'];
                        if (this.callbacks) this.deliver(...result);
                        else this.result = result;
                    },
                    onError: (...args) => fail('onError', args),
                    onTimeout: (...args) => fail('onTimeout', args),
                    onAbort: (...args) => this.callbacks?.onAbort?.(...args),
                });
            };
            start(direct, false);
        }

        deliver(response, xhr, route) {
            const { callbacks, stats, context } = this;
            if (context.frag?.type === 'main' && context.frag.duration > 0) {
                policy.sample = { route, bytes: stats.loaded, duration: context.frag.duration,
                    seconds: (stats.loading.end - stats.loading.start) / 1000 };
            }
            callbacks.onProgress?.(stats, context, response.data, xhr);
            callbacks.onSuccess(response, stats, context, xhr);
        }

        abort() {
            if (this.context?.frag?.type === 'main') cancel();
            (this.adopted || this).loader.abort();
        }

        destroy() {
            (this.adopted || this).loader.destroy();
        }
    }
    return FragmentLoader;
}
