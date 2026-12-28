// 每次播放独立记录各 CDN 的线路。保留原请求，避免慢网下反复丢弃已下载的数据。
function createFragmentLoader() {
    const routes = new Map();
    const Loader = Hls.DefaultConfig.loader;
    return class FragmentLoader {
        constructor(config) {
            this.config = config;
            this.primary = new Loader(config);
            // hls.js 在 load 之前就保存此对象的引用。
            this.stats = this.primary.stats;
        }

        load(context, config, callbacks) {
            this.context = context;
            const url = new URL(context.url, location.href);
            const proxied = url.origin === location.origin && url.pathname.startsWith(PROXY_URL);
            if (proxied || !/^https?:$/.test(url.protocol) || this.config.progressive) {
                this.primary.load(context, config, callbacks);
                return;
            }
            const route = routes.get(url.origin) || { direct: false, nextProbe: 0 };
            routes.set(url.origin, route);
            const canDirect = location.protocol !== 'https:' || url.protocol === 'https:';
            const firstDirect = route.direct;
            let failures = 0;

            const startBackup = () => {
                if (this.done || this.backup) return;
                clearTimeout(this.timer);
                route.nextProbe = Date.now() + 30000;
                this.backup = new Loader(this.config);
                start(this.backup, !firstDirect);
            };
            const start = (loader, direct) => {
                const request = { ...context, url: direct ? context.url : PROXY_URL + encodeURIComponent(context.url) };
                const fail = (type, args) => {
                    if (this.done) return;
                    if (++failures === 1 && canDirect) return startBackup();
                    this.done = true;
                    clearTimeout(this.timer);
                    callbacks[type](...args);
                };
                // 非渐进式 XHR 仅在完成时交付数据，确保只向解码器提交一次。
                loader.load(request, { ...config }, {
                    onSuccess: (response, stats, ctx, xhr) => {
                        if (this.done) return;
                        this.done = true;
                        clearTimeout(this.timer);
                        route.direct = direct;
                        if (loader !== this.primary) {
                            this.primary.destroy();
                            Object.assign(this.stats, stats);
                        } else {
                            this.backup?.destroy();
                        }
                        callbacks.onProgress?.(this.stats, context, response.data, xhr);
                        callbacks.onSuccess(response, this.stats, context, xhr);
                    },
                    onError: (...args) => fail('onError', args),
                    onTimeout: (...args) => fail('onTimeout', args),
                    onAbort: callbacks.onAbort,
                });
            };
            if (canDirect && Date.now() >= route.nextProbe) {
                const delay = Math.max(1200, Math.min(4000, (context.frag?.duration || 4) * 500));
                this.timer = setTimeout(startBackup, delay);
            }
            start(this.primary, firstDirect);
        }

        abort() {
            if (this.done) return;
            this.done = true;
            clearTimeout(this.timer);
            this.backup?.destroy();
            this.primary.abort();
        }

        destroy() {
            this.done = true;
            clearTimeout(this.timer);
            this.primary.destroy();
            this.backup?.destroy();
        }
    };
}
