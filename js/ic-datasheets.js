(function (root) {
    'use strict';

    // Verified direct official datasheet overrides for ICs whose TI symlink uses a
    // revision suffix, combined 54/74 family PDF, SDLS document ID, another
    // manufacturer's official PDF (STMicroelectronics, Sharp, Analog Devices/Adafruit),
    // or AllDatasheet archival lookup for discontinued 1970s–1980s vintage TTL parts.
    const DATASHEET_OVERRIDES = {
        // TI 54/74 combined & revision-suffixed direct PDFs (all HTTP 200 application/pdf verified)
        '7401':  { url: 'https://www.ti.com/lit/ds/symlink/sn54ls01.pdf',   source: 'Texas Instruments (PDF)', part: 'SN74LS01' },
        '7443':  { url: 'https://www.ti.com/lit/ds/symlink/sn74ls42.pdf',   source: 'Texas Instruments (PDF)', part: 'SN7443A / SN74LS42' },
        '7444':  { url: 'https://www.ti.com/lit/ds/symlink/sn74ls42.pdf',   source: 'Texas Instruments (PDF)', part: 'SN7444A / SN74LS42' },
        '7448':  { url: 'https://www.ti.com/lit/ds/symlink/sn74ls47.pdf',   source: 'Texas Instruments (PDF)', part: 'SN74LS48' },
        '7454':  { url: 'https://www.ti.com/lit/ds/symlink/sn54ls54.pdf',   source: 'Texas Instruments (PDF)', part: 'SN74LS54' },
        '7464':  { url: 'https://www.ti.com/lit/ds/symlink/sn54s64.pdf',    source: 'Texas Instruments (PDF)', part: 'SN74LS64 / SN54S64' },
        '7476':  { url: 'https://www.ti.com/lit/ds/symlink/sn54ls76a.pdf',  source: 'Texas Instruments (PDF)', part: 'SN74LS76A' },
        '7483':  { url: 'https://www.ti.com/lit/ds/sdls095a/sdls095a.pdf',  source: 'Texas Instruments (PDF)', part: 'SN74LS83A' },
        '7486':  { url: 'https://www.ti.com/lit/ds/symlink/sn74ls86a.pdf',  source: 'Texas Instruments (PDF)', part: 'SN74LS86A' },
        '74139': { url: 'https://www.ti.com/lit/ds/symlink/sn74ls139a.pdf', source: 'Texas Instruments (PDF)', part: 'SN74LS139A' },
        '74147': { url: 'https://www.ti.com/lit/ds/symlink/sn74ls148.pdf',  source: 'Texas Instruments (PDF)', part: 'SN74LS147' },
        '74154': { url: 'https://www.ti.com/lit/ds/symlink/cd74hc154.pdf',  source: 'Texas Instruments (PDF)', part: 'CD74HC154 / 74LS154' },
        '74155': { url: 'https://www.ti.com/lit/ds/symlink/sn74ls155a.pdf', source: 'Texas Instruments (PDF)', part: 'SN74LS155A' },
        '74160': { url: 'https://www.ti.com/lit/ds/symlink/sn74ls161a.pdf', source: 'Texas Instruments (PDF)', part: 'SN74LS160A' },
        '74162': { url: 'https://www.ti.com/lit/ds/symlink/sn74ls161a.pdf', source: 'Texas Instruments (PDF)', part: 'SN74LS162A' },
        '74165': { url: 'https://www.ti.com/lit/ds/symlink/sn74ls165a.pdf', source: 'Texas Instruments (PDF)', part: 'SN74LS165A' },
        '74181': { url: 'https://www.ti.com/lit/ds/symlink/sn54ls181.pdf',  source: 'Texas Instruments (PDF)', part: 'SN74LS181' },
        '74182': { url: 'https://www.ti.com/lit/ds/symlink/sn54s182.pdf',   source: 'Texas Instruments (PDF)', part: 'SN74LS182 / SN54S182' },
        '74190': { url: 'https://www.ti.com/lit/ds/symlink/sn74ls191.pdf',  source: 'Texas Instruments (PDF)', part: 'SN74LS190' },
        '74192': { url: 'https://www.ti.com/lit/ds/symlink/sn74ls193.pdf',  source: 'Texas Instruments (PDF)', part: 'SN74LS192' },
        '74195': { url: 'https://www.ti.com/lit/ds/symlink/cd74hc195.pdf',  source: 'Texas Instruments (PDF)', part: 'CD74HC195 / 74LS195A' },

        // Vintage / discontinued 1970s–1980s TTL parts (Motorola / Fairchild / TI archival scans)
        '7413':  { url: 'https://www.alldatasheet.com/view.jsp?Searchword=SN74LS13',   source: 'AllDatasheet (Motorola / TI Archive)', part: 'SN74LS13' },
        '7418':  { url: 'https://www.alldatasheet.com/view.jsp?Searchword=SN74LS18',   source: 'AllDatasheet (TI Archive)',            part: 'SN74LS18' },
        '7419':  { url: 'https://www.alldatasheet.com/view.jsp?Searchword=SN74LS19',   source: 'AllDatasheet (TI Archive)',            part: 'SN74LS19' },
        '7424':  { url: 'https://www.alldatasheet.com/view.jsp?Searchword=SN74LS24',   source: 'AllDatasheet (TI Archive)',            part: 'SN74LS24' },
        '7434':  { url: 'https://www.alldatasheet.com/view.jsp?Searchword=SN74LS34',   source: 'AllDatasheet (Signetics / TI Archive)',part: 'SN74LS34' },
        '7436':  { url: 'https://www.alldatasheet.com/view.jsp?Searchword=SN7436',     source: 'AllDatasheet (TI Archive)',            part: 'SN7436' },
        '7458':  { url: 'https://www.alldatasheet.com/view.jsp?Searchword=SN74LS58',   source: 'AllDatasheet (TI Archive)',            part: 'SN74LS58' },
        '7487':  { url: 'https://www.alldatasheet.com/view.jsp?Searchword=SN74H87',    source: 'AllDatasheet (TI Archive)',            part: 'SN74H87' },
        '74381': { url: 'https://www.alldatasheet.com/view.jsp?Searchword=SN74LS381A', source: 'AllDatasheet (Motorola / TI Archive)', part: 'SN74LS381A' },

        // Analog / Power / Driver / Sensor ICs (Logic IC Lab & 2D Electronics Lab)
        'NE555':       { url: 'https://www.ti.com/lit/ds/symlink/ne555.pdf',                                    source: 'Texas Instruments (PDF)',  part: 'NE555' },
        'ic555':       { url: 'https://www.ti.com/lit/ds/symlink/ne555.pdf',                                    source: 'Texas Instruments (PDF)',  part: 'NE555P' },
        'opamp':       { url: 'https://www.ti.com/lit/ds/symlink/lm741.pdf',                                    source: 'Texas Instruments (PDF)',  part: 'LM741' },
        'l293d':       { url: 'https://www.ti.com/lit/ds/symlink/l293d.pdf',                                    source: 'Texas Instruments (PDF)',  part: 'L293D' },
        'reg7805':     { url: 'https://www.st.com/resource/en/datasheet/l78.pdf',                               source: 'STMicroelectronics (PDF)', part: 'L7805CV' },
        'reg33':       { url: 'https://www.st.com/resource/en/datasheet/ld1117.pdf',                            source: 'STMicroelectronics (PDF)', part: 'LD33V / LD1117' },
        'optocoupler': { url: 'https://www.futurlec.com/Datasheet/LED/PC817.pdf',                               source: 'Sharp (PDF)',              part: 'PC817' },
        'tmp36':       { url: 'https://cdn-learn.adafruit.com/downloads/pdf/tmp36-temperature-sensor.pdf',      source: 'Analog Devices / Guide (PDF)', part: 'TMP36' }
    };

    function normalizeTiBasePart(partNumber) {
        let s = String(partNumber || '').trim().toLowerCase();
        if (!s) return '';
        if (s === 'ne555p') return 'ne555';
        if (s === 'cd4017be') return 'cd4017b';
        if (/^cd74hc\d+e$/.test(s)) return s.slice(0, -1);
        if (/^sn74[a-z0-9]+n$/.test(s)) return s.slice(0, -1);
        return s;
    }

    function getDatasheetInfo(modelOrKind, spec = null) {
        const key = String(modelOrKind || '').trim();
        if (!key) return null;

        if (DATASHEET_OVERRIDES[key]) {
            return { ...DATASHEET_OVERRIDES[key] };
        }

        const pn = spec?.partNumber || key;
        const base = normalizeTiBasePart(pn);
        if (!base) return null;

        if (/^(sn74|sn54|cd40|cd74|ne555|lm741|l293d)/i.test(base)) {
            return {
                url: `https://www.ti.com/lit/ds/symlink/${base}.pdf`,
                source: 'Texas Instruments (PDF)',
                part: base.toUpperCase()
            };
        }

        return {
            url: `https://www.alldatasheet.com/view.jsp?Searchword=${encodeURIComponent(pn)}`,
            source: 'AllDatasheet',
            part: String(pn).toUpperCase()
        };
    }

    const api = {
        DATASHEET_OVERRIDES,
        normalizeTiBasePart,
        getDatasheetInfo
    };

    root.LogicICDatasheets = api;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
})(typeof window !== 'undefined' ? window : globalThis);
