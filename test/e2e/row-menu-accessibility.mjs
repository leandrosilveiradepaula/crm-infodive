// WCAG 2.4.1 concerns repeated blocks across pages. During a temporary
// modal menu the page's navigation is deliberately inert. Axe can request
// manual review of the whole document even though there is no repeated block
// in the active menu. Keep the raw finding; require independent keyboard
// evidence and a clean whole-document audit after the menu closes.
export function rowMenuAccessibilityDisposition(open, closed, proof) {
    if (open?.violationsCount !== 0 || closed?.violationsCount !== 0 || closed?.incompleteCount !== 0 ||
        !proof?.skipNavigation || !proof?.isolated || !proof?.focus || !proof?.visible ||
        !proof?.noRepeatedNavigation || !proof?.backgroundBlocked || !proof?.restored) return 'unresolved';
    if (open.incompleteCount === 0) return 'automated-pass';
    if (open.incompleteCount !== 1 || open.incomplete?.length !== 1) return 'unresolved';
    const finding = open.incomplete[0];
    if (finding.rule !== 'bypass' || finding.count !== 1 || finding.samples?.length !== 1) return 'unresolved';
    const sample = finding.samples[0];
    const checkIds = (sample.checks ?? []).map(check => check.id).sort().join(',');
    return sample.resolved === true && sample.levels?.[0]?.tag === 'html' &&
        checkIds === 'header-present,internal-link-present,landmark' &&
        sample.checks.every(check => check.reason === 'undetermined')
        ? 'reviewed-wcag-2.4.1' : 'unresolved';
}
