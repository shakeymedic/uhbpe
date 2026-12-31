// Checks the two scores on the PE page.
// Two-level Wells score for PE (NICE NG158): DVT signs 3, PE most likely diagnosis 3, heart rate
// over 100 1.5, immobilisation or surgery 1.5, previous DVT/PE 1.5, haemoptysis 1, malignancy 1.
// More than 4 = PE likely, 4 or less = PE unlikely.
// sPESI (Jimenez et al, Arch Intern Med 2010): age over 80, cancer, chronic cardiopulmonary
// disease, pulse 110 or more, systolic under 100, SaO2 under 90%: 1 point each; 1 or more = high risk.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { openPage, closeBrowser, text } from './helpers.mjs';

after(closeBrowser);

const WELLS = { 'Clinical signs and symptoms of DVT': 3, 'An alternative diagnosis is less likely than PE': 3,
    'Heart rate > 100 bpm': 1.5, 'Immobilisation for >3 days or surgery in previous 4 weeks': 1.5,
    'Previous DVT/PE': 1.5, 'Haemoptysis': 1, 'Malignancy (on treatment, treated in last 6 months, or palliative)': 1 };
const SPESI = ['Age > 80 years', 'History of cancer', 'History of chronic cardiopulmonary disease', 'Pulse ≥ 110 bpm',
    'Systolic BP < 100 mmHg', 'Arterial oxygen saturation < 90%'];

const items = (p, form) => p.$$eval(`#${form} input[type="checkbox"]`, (els) =>
    els.map((el) => ({ label: el.closest('label').textContent.replace(/\s+/g, ' ').trim(), score: Number(el.dataset.score) })));
async function tick(p, form, label) {
    await p.evaluate(([form, label]) => {
        const box = [...document.querySelectorAll(`#${form} input[type="checkbox"]`)]
            .find((el) => el.closest('label').textContent.replace(/\s+/g, ' ').trim() === label);
        box.checked = !box.checked;
        box.dispatchEvent(new Event('change', { bubbles: true }));
    }, [form, label]);
}

// Run on the UHB page and on the general version in generic/ (which says 'Not Low Risk' for sPESI 1+).
for (const [file, HIGH] of [['index.html', 'High Risk'], ['generic/index.html', 'Not Low Risk']]) {
    test(`${file}: loads with no script errors; both scores start at 0`, async () => {
        const p = await openPage(file);
        assert.deepEqual(p.errors, []);
        assert.equal(await text(p, '#wells-score'), '0');
        assert.equal(await text(p, '#wells-result'), 'PE Unlikely');
        assert.equal(await text(p, '#spesi-score'), '0');
        assert.equal(await text(p, '#spesi-result'), 'Low Risk');
    });

    test(`${file}: Wells items carry the published points, and nothing else is on the list`, async () => {
        const p = await openPage(file);
        assert.deepEqual(Object.fromEntries((await items(p, 'wells-form')).map((i) => [i.label, i.score])), WELLS);
    });

    test(`${file}: sPESI items are the six published ones, 1 point each`, async () => {
        const p = await openPage(file);
        const got = await items(p, 'spesi-form');
        assert.deepEqual(got.map((i) => i.label), SPESI);
        assert.ok(got.every((i) => i.score === 1));
    });

    test(`${file}: Wells: 4 is unlikely, 4.5 is likely, all items total 12.5`, async () => {
        const p = await openPage(file);
        await tick(p, 'wells-form', 'Heart rate > 100 bpm');
        await tick(p, 'wells-form', 'Previous DVT/PE');
        await tick(p, 'wells-form', 'Haemoptysis');
        assert.equal(await text(p, '#wells-score'), '4');
        assert.equal(await text(p, '#wells-result'), 'PE Unlikely');
        await tick(p, 'wells-form', 'Haemoptysis');
        await tick(p, 'wells-form', 'Immobilisation for >3 days or surgery in previous 4 weeks');
        assert.equal(await text(p, '#wells-score'), '4.5');
        assert.equal(await text(p, '#wells-result'), 'PE Likely');
        await tick(p, 'wells-form', 'Haemoptysis');
        for (const l of ['Clinical signs and symptoms of DVT', 'An alternative diagnosis is less likely than PE',
            'Malignancy (on treatment, treated in last 6 months, or palliative)']) await tick(p, 'wells-form', l);
        assert.equal(await text(p, '#wells-score'), '12.5');
    });

    test(`${file}: sPESI: any one item is not low risk; reset clears it`, async () => {
        const p = await openPage(file);
        await tick(p, 'spesi-form', 'Pulse ≥ 110 bpm');
        assert.equal(await text(p, '#spesi-score'), '1');
        assert.equal(await text(p, '#spesi-result'), HIGH);
        await p.click('#reset-spesi');
        assert.equal(await text(p, '#spesi-score'), '0');
        assert.equal(await text(p, '#spesi-result'), 'Low Risk');
    });
}

test('generic/index.html names no Trust or local guideline', async () => {
    const { readFileSync } = await import('node:fs');
    const html = readFileSync(new URL('../generic/index.html', import.meta.url), 'utf8');
    assert.doesNotMatch(html, /\b(UHB|CG062|Birmingham|Heartlands|QEHB)\b/);
});
