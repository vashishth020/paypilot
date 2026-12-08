function hostnameFromURL(url) {
    try {
        if ('string' == typeof url) return new URL(url).hostname;
        if ('url' in url) return new URL(url.url).hostname;
        return url.hostname;
    } catch  {
        return null;
    }
}
function isHostOnDenyList(url, options) {
    const hostname = hostnameFromURL(url);
    const defaultNotDenied = {
        hostname,
        isHostDenied: false
    };
    if (!options.payloadHostDenyList?.length || !hostname?.trim().length) return defaultNotDenied;
    for (const deny of options.payloadHostDenyList)if (hostname.endsWith(deny)) return {
        hostname,
        isHostDenied: true
    };
    return defaultNotDenied;
}
export { isHostOnDenyList };
