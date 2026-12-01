/** Runs in the browser on real shared CRM primitives. Do not read text/values
 * of operational records. Fixture identities and CSS tuples are sufficient. */
export function inspectTypographyControls() {
    const cases = [
        ['label', 'label', 'LABEL'], ['input', 'control', 'INPUT'],
        ['select', 'control', 'SELECT'], ['textarea', 'control', 'TEXTAREA'],
        ['badge', 'badge', 'SPAN'], ['button', 'control', 'BUTTON'],
        ['radix', 'control', 'BUTTON'], ['tab', 'control', 'BUTTON'],
    ];
    const failures = [];
    let checked = 0;
    for (const [id, role, tag] of cases) {
        const elements = document.querySelectorAll(`[data-qa-type="${id}"]`);
        if (elements.length !== 1) { failures.push({ id, code: 'FIXTURE_COUNT', count: elements.length }); continue; }
        const element = elements[0];
        const style = getComputedStyle(element);
        const expectedRole = `ds-type-${role}`;
        const assigned = [...element.classList].filter(c => c.startsWith('ds-type-'));
        const size = parseFloat(style.getPropertyValue(`--${expectedRole}-size`));
        const weight = parseFloat(style.getPropertyValue(`--${expectedRole}-weight`));
        const leading = parseFloat(style.getPropertyValue(`--${expectedRole}-leading`));
        const actualSize = parseFloat(style.fontSize);
        const actualLine = parseFloat(style.lineHeight);
        const arrow = id === 'select' ? element.nextElementSibling : null;
        const arrowStyle = arrow ? getComputedStyle(arrow) : null;
        const arrowBounds = arrow?.getBoundingClientRect();
        const fieldBounds = element.getBoundingClientRect();
        const separateIndicator = id !== 'select' || (
            element.parentElement?.classList.contains('ds-native-select-frame') &&
            style.backgroundImage === 'none' && arrow?.classList.contains('ds-native-select-indicator') &&
            arrow.getAttribute('aria-hidden') === 'true' && arrowStyle?.pointerEvents === 'none' &&
            arrowStyle.display !== 'none' && arrowBounds.width > 0 &&
            arrowBounds.left >= fieldBounds.right - parseFloat(style.paddingInlineEnd) &&
            arrowBounds.right <= fieldBounds.right
        );
        if (element.tagName !== tag || !element.getClientRects().length ||
            assigned.length !== 1 || assigned[0] !== expectedRole ||
            ![size, weight, leading, actualSize, actualLine].every(Number.isFinite) ||
            Math.abs(actualSize - size) > 0.05 || Number(style.fontWeight) !== weight ||
            Math.abs(actualLine - size * leading) > 0.2 ||
            style.textTransform === 'uppercase' || Math.abs(parseFloat(style.letterSpacing) || 0) > 0.01 ||
            (id === 'select' && style.appearance !== 'none') || !separateIndicator) {
            failures.push({ id, code: 'TYPE_CONTRACT', role: assigned, tag: element.tagName,
                size: style.fontSize, weight: style.fontWeight, line: style.lineHeight,
                expectedSize: size, expectedWeight: weight, expectedLeading: leading,
                appearance: id === 'select' ? style.appearance : undefined, separateIndicator });
        }
        checked++;
    }
    return { checked, failures };
}
