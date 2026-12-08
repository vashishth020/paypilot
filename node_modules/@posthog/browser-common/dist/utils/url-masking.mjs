const MASKED = '<masked>';
const PERSONAL_DATA_CAMPAIGN_PARAMS = [
    'gclid',
    'gclsrc',
    'dclid',
    'gbraid',
    'wbraid',
    'fbclid',
    'msclkid',
    'twclid',
    'li_fat_id',
    'igshid',
    'ttclid',
    'rdt_cid',
    'epik',
    'qclid',
    'sccid',
    'oppref',
    'bfcid',
    'irclid',
    '_kx'
];
const SNAPCHAT_CLICK_ID_ALIASES = [
    'ScCid',
    'SsCid'
];
const PERSONAL_DATA_URL_PARAMS = /* @__PURE__ */ (()=>[
        ...PERSONAL_DATA_CAMPAIGN_PARAMS,
        ...SNAPCHAT_CLICK_ID_ALIASES,
        'sscid'
    ])();
const decodeQueryKey = (key)=>{
    const withSpaces = key.replace(/\+/g, ' ');
    try {
        return decodeURIComponent(withSpaces);
    } catch  {
        return withSpaces.replace(/(?:%[0-9a-fA-F]{2})+/g, (seq)=>{
            try {
                return decodeURIComponent(seq);
            } catch  {
                return seq.replace(/%[0-7][0-9a-fA-F]/g, (ascii)=>decodeURIComponent(ascii));
            }
        });
    }
};
const maskQueryParams = function(url, maskedParams, mask) {
    if (!url || !maskedParams || !maskedParams.length || !url.includes('?')) return url;
    const splitHash = url.split(/#(.*)/);
    const withoutHash = splitHash[0] || '';
    const hash = splitHash[1];
    const splitQuery = withoutHash.split(/\?(.*)/);
    const queryString = splitQuery[1];
    if (null == queryString) return url;
    const maskedParamSet = new Set(maskedParams);
    const isMaskedKey = (rawKey)=>{
        if (maskedParamSet.has(rawKey)) return true;
        return (rawKey.includes('%') || rawKey.includes('+')) && maskedParamSet.has(decodeQueryKey(rawKey));
    };
    const urlWithoutQueryAndHash = splitQuery[0];
    const queryParts = queryString.split('&');
    const paramStrings = [];
    for(let i = 0; i < queryParts.length; i++){
        const pieces = queryParts[i].split('?');
        let j = 0;
        while(j < pieces.length && !isMaskedKey(pieces[j].split('=')[0]))j++;
        if (j < pieces.length) paramStrings.push(pieces.slice(0, j).concat(pieces[j].split('=')[0] + '=' + mask).join('?'));
        else paramStrings.push(queryParts[i]);
    }
    let result = urlWithoutQueryAndHash + '?' + paramStrings.join('&');
    if (null != hash) result += '#' + hash;
    return result;
};
export { MASKED, PERSONAL_DATA_CAMPAIGN_PARAMS, PERSONAL_DATA_URL_PARAMS, SNAPCHAT_CLICK_ID_ALIASES, maskQueryParams };
