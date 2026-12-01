/** Validate real measured geometry, independent of localized error messages. */
export function opportunityPlacementFailure(bounds) {
    const { left, right, top, bottom, width, height, translate } = bounds;
    if (![left, right, top, bottom, width, height].every(Number.isFinite) ||
        width <= 0 || height <= 0 || right <= left || bottom <= top) {
        return 'CRM_DEAL_INSPECTOR_INVALID_GEOMETRY';
    }
    if (left < -1 || top < -1 || right > width + 1 || bottom > height + 1 || translate !== 'none') {
        return 'CRM_DEAL_INSPECTOR_OUTSIDE_VIEWPORT';
    }
    if (width >= 1024) {
        if (Math.abs(right - width) > 2 || Math.abs(top) > 2 || Math.abs(bottom - height) > 2) {
            return 'CRM_DEAL_INSPECTOR_NOT_DOCKED';
        }
    } else if (Math.abs(left - (width - right)) > 2 || Math.abs(top - (height - bottom)) > 2) {
        return 'CRM_DEAL_INSPECTOR_NOT_CENTERED';
    }
    return null;
}
